// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title CreatorTipJar
/// @notice Creator profiles, instant USDC tips, membership tiers and escrowed
///         funding goals on Arc, where USDC is the native gas token.
/// @dev Trust model:
///      - Tips and membership payments are forwarded directly to the creator.
///        The contract never custodies them; there is no platform fee and no
///        owner withdrawal function.
///      - Goal contributions are escrowed with per-contributor accounting.
///        A funded goal can be withdrawn by its creator; a failed or cancelled
///        goal refunds every contributor in full (pull payments).
///      - The owner may pause NEW activity in an emergency. Pausing can never
///        block refunds or withdrawal of a successfully funded goal, and the
///        owner cannot move user funds.
contract CreatorTipJar {
    // ------------------------------------------------------------------ types

    struct Creator {
        address payout;
        string handle;
        string displayName;
        string bio;
        string category;
        uint256 totalTipsReceived;
        uint256 tipCount;
        uint256 totalMembershipRevenue;
        uint256 supporterCount;
        bool exists;
    }

    struct Tier {
        string name;
        uint256 price; // native USDC (18 decimals on Arc)
        uint32 durationDays;
        bool active;
    }

    struct Goal {
        bytes32 creatorKey;
        address creator;
        string title;
        uint256 target;
        uint256 raised;
        uint64 deadline;
        bool withdrawn;
        bool cancelled;
    }

    // ------------------------------------------------------------------ state

    address public owner;
    bool public paused;

    uint256 public constant MAX_TIERS = 3;
    uint256 public constant MAX_GOAL_DURATION = 180 days;
    uint256 public constant MAX_MESSAGE_BYTES = 280;

    mapping(bytes32 => Creator) private _creators; // keccak256(handle) => creator
    mapping(address => bytes32) private _handleKeyOf; // creator address => handle key
    string[] private _handles;

    mapping(bytes32 => Tier[3]) private _tiers;
    mapping(bytes32 => mapping(address => uint256)) public membershipExpiry;
    mapping(bytes32 => mapping(address => uint8)) public membershipTier;

    mapping(bytes32 => mapping(address => bool)) private _isSupporter;
    mapping(bytes32 => mapping(address => uint256)) public supporterTotal;

    Goal[] private _goals;
    mapping(uint256 => mapping(address => uint256)) public contributionOf;

    uint256 private _reentrancyStatus = 1;

    // ----------------------------------------------------------------- events

    event CreatorRegistered(address indexed creator, string handle, string displayName, string category);
    event CreatorProfileUpdated(address indexed creator, string handle);
    event TipSent(string indexed handle, address indexed from, address indexed to, uint256 amount, string message);
    event TierConfigured(string indexed handle, uint8 tierIndex, string name, uint256 price, uint32 durationDays, bool active);
    event MembershipPurchased(string indexed handle, address indexed member, uint8 tierIndex, uint256 price, uint256 newExpiry);
    event GoalCreated(uint256 indexed goalId, string indexed handle, address indexed creator, string title, uint256 target, uint64 deadline);
    event GoalContribution(uint256 indexed goalId, address indexed contributor, uint256 amount, uint256 totalRaised);
    event GoalWithdrawn(uint256 indexed goalId, address indexed creator, uint256 amount);
    event GoalCancelled(uint256 indexed goalId, address indexed creator);
    event GoalRefundClaimed(uint256 indexed goalId, address indexed contributor, uint256 amount);
    event Paused(bool paused);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    // ----------------------------------------------------------------- errors

    error NotOwner();
    error ContractPaused();
    error ReentrantCall();
    error InvalidHandle();
    error HandleTaken();
    error AlreadyRegistered();
    error CreatorNotFound();
    error InvalidAmount();
    error MessageTooLong();
    error TransferFailed();
    error InvalidTier();
    error TierInactive();
    error WrongPayment();
    error GoalNotFound();
    error GoalClosed();
    error GoalNotFunded();
    error GoalNotRefundable();
    error NothingToRefund();
    error NotGoalCreator();
    error InvalidDeadline();
    error ZeroAddress();

    // -------------------------------------------------------------- modifiers

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert ContractPaused();
        _;
    }

    modifier nonReentrant() {
        if (_reentrancyStatus != 1) revert ReentrantCall();
        _reentrancyStatus = 2;
        _;
        _reentrancyStatus = 1;
    }

    constructor() {
        owner = msg.sender;
    }

    /// @dev Plain transfers are rejected so funds can never get trapped here.
    receive() external payable {
        revert InvalidAmount();
    }

    fallback() external payable {
        revert InvalidAmount();
    }

    // ------------------------------------------------------------------ admin

    /// @notice Emergency pause for new activity. Refunds and withdrawal of a
    ///         funded goal always remain available.
    function setPaused(bool paused_) external onlyOwner {
        paused = paused_;
        emit Paused(paused_);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    // --------------------------------------------------------------- creators

    /// @notice Register a unique creator handle. One profile per address.
    /// @param handle 3-24 chars: lowercase letters, digits, underscore.
    function registerCreator(
        string calldata handle,
        string calldata displayName,
        string calldata bio,
        string calldata category
    ) external whenNotPaused {
        if (_handleKeyOf[msg.sender] != bytes32(0)) revert AlreadyRegistered();
        bytes32 key = _validateAndKey(handle);
        if (_creators[key].exists) revert HandleTaken();
        _validateProfile(displayName, bio, category);

        Creator storage c = _creators[key];
        c.payout = msg.sender;
        c.handle = handle;
        c.displayName = displayName;
        c.bio = bio;
        c.category = category;
        c.exists = true;

        _handleKeyOf[msg.sender] = key;
        _handles.push(handle);
        emit CreatorRegistered(msg.sender, handle, displayName, category);
    }

    function updateProfile(
        string calldata displayName,
        string calldata bio,
        string calldata category
    ) external {
        bytes32 key = _handleKeyOf[msg.sender];
        if (key == bytes32(0)) revert CreatorNotFound();
        _validateProfile(displayName, bio, category);
        Creator storage c = _creators[key];
        c.displayName = displayName;
        c.bio = bio;
        c.category = category;
        emit CreatorProfileUpdated(msg.sender, c.handle);
    }

    // ------------------------------------------------------------------- tips

    /// @notice Tip a creator in native USDC. Funds go straight to the creator.
    function tip(string calldata handle, string calldata message)
        external
        payable
        whenNotPaused
        nonReentrant
    {
        if (msg.value == 0) revert InvalidAmount();
        if (bytes(message).length > MAX_MESSAGE_BYTES) revert MessageTooLong();
        bytes32 key = keccak256(bytes(handle));
        Creator storage c = _creators[key];
        if (!c.exists) revert CreatorNotFound();

        // Effects before interaction.
        c.totalTipsReceived += msg.value;
        c.tipCount += 1;
        if (!_isSupporter[key][msg.sender]) {
            _isSupporter[key][msg.sender] = true;
            c.supporterCount += 1;
        }
        supporterTotal[key][msg.sender] += msg.value;

        (bool ok, ) = c.payout.call{value: msg.value}("");
        if (!ok) revert TransferFailed();
        emit TipSent(handle, msg.sender, c.payout, msg.value, message);
    }

    // -------------------------------------------------------------- membership

    /// @notice Create or update one of your (max 3) membership tiers.
    function setTier(
        uint8 tierIndex,
        string calldata name,
        uint256 price,
        uint32 durationDays,
        bool active
    ) external {
        bytes32 key = _handleKeyOf[msg.sender];
        if (key == bytes32(0)) revert CreatorNotFound();
        if (tierIndex >= MAX_TIERS) revert InvalidTier();
        if (bytes(name).length == 0 || bytes(name).length > 48) revert InvalidTier();
        if (price == 0 || durationDays == 0 || durationDays > 365) revert InvalidTier();

        _tiers[key][tierIndex] = Tier({name: name, price: price, durationDays: durationDays, active: active});
        emit TierConfigured(_creators[key].handle, tierIndex, name, price, durationDays, active);
    }

    /// @notice Buy or renew a membership. Renewing extends from the current
    ///         expiry if still active, otherwise from now.
    function buyMembership(string calldata handle, uint8 tierIndex)
        external
        payable
        whenNotPaused
        nonReentrant
    {
        bytes32 key = keccak256(bytes(handle));
        Creator storage c = _creators[key];
        if (!c.exists) revert CreatorNotFound();
        if (tierIndex >= MAX_TIERS) revert InvalidTier();
        Tier storage tier = _tiers[key][tierIndex];
        if (!tier.active) revert TierInactive();
        if (msg.value != tier.price) revert WrongPayment();

        uint256 current = membershipExpiry[key][msg.sender];
        uint256 start = current > block.timestamp ? current : block.timestamp;
        uint256 newExpiry = start + uint256(tier.durationDays) * 1 days;
        membershipExpiry[key][msg.sender] = newExpiry;
        membershipTier[key][msg.sender] = tierIndex;
        c.totalMembershipRevenue += msg.value;
        if (!_isSupporter[key][msg.sender]) {
            _isSupporter[key][msg.sender] = true;
            c.supporterCount += 1;
        }
        supporterTotal[key][msg.sender] += msg.value;

        (bool ok, ) = c.payout.call{value: msg.value}("");
        if (!ok) revert TransferFailed();
        emit MembershipPurchased(handle, msg.sender, tierIndex, msg.value, newExpiry);
    }

    function isMember(string calldata handle, address member) external view returns (bool) {
        return membershipExpiry[keccak256(bytes(handle))][member] > block.timestamp;
    }

    // ------------------------------------------------------------------ goals

    /// @notice Create an escrowed funding goal.
    function createGoal(string calldata title, uint256 target, uint64 deadline)
        external
        whenNotPaused
        returns (uint256 goalId)
    {
        bytes32 key = _handleKeyOf[msg.sender];
        if (key == bytes32(0)) revert CreatorNotFound();
        if (bytes(title).length == 0 || bytes(title).length > 120) revert InvalidAmount();
        if (target == 0) revert InvalidAmount();
        if (deadline <= block.timestamp || deadline > block.timestamp + MAX_GOAL_DURATION) {
            revert InvalidDeadline();
        }
        goalId = _goals.length;
        _goals.push(
            Goal({
                creatorKey: key,
                creator: msg.sender,
                title: title,
                target: target,
                raised: 0,
                deadline: deadline,
                withdrawn: false,
                cancelled: false
            })
        );
        emit GoalCreated(goalId, _creators[key].handle, msg.sender, title, target, deadline);
    }

    /// @notice Contribute to a goal. Funds are escrowed until the goal is
    ///         funded (creator withdraws) or fails (you claim a refund).
    function contribute(uint256 goalId) external payable whenNotPaused nonReentrant {
        if (msg.value == 0) revert InvalidAmount();
        Goal storage g = _goal(goalId);
        if (g.withdrawn || g.cancelled || block.timestamp >= g.deadline) revert GoalClosed();
        g.raised += msg.value;
        contributionOf[goalId][msg.sender] += msg.value;
        emit GoalContribution(goalId, msg.sender, msg.value, g.raised);
    }

    /// @notice Creator withdraws a goal that reached its target.
    /// @dev Available even while paused: pausing must never trap funds.
    function withdrawGoal(uint256 goalId) external nonReentrant {
        Goal storage g = _goal(goalId);
        if (msg.sender != g.creator) revert NotGoalCreator();
        if (g.withdrawn || g.cancelled) revert GoalClosed();
        if (g.raised < g.target) revert GoalNotFunded();
        uint256 amount = g.raised;
        g.withdrawn = true;
        g.raised = 0;
        (bool ok, ) = g.creator.call{value: amount}("");
        if (!ok) revert TransferFailed();
        emit GoalWithdrawn(goalId, msg.sender, amount);
    }

    /// @notice Creator cancels a goal; all contributors can then refund.
    function cancelGoal(uint256 goalId) external {
        Goal storage g = _goal(goalId);
        if (msg.sender != g.creator) revert NotGoalCreator();
        if (g.withdrawn || g.cancelled) revert GoalClosed();
        g.cancelled = true;
        emit GoalCancelled(goalId, msg.sender);
    }

    /// @notice Claim a full refund from a cancelled goal, or a goal whose
    ///         deadline passed without reaching its target.
    /// @dev Available even while paused.
    function claimRefund(uint256 goalId) external nonReentrant {
        Goal storage g = _goal(goalId);
        bool failed = block.timestamp >= g.deadline && g.raised < g.target;
        if (!g.cancelled && !failed) revert GoalNotRefundable();
        if (g.withdrawn) revert GoalClosed();
        uint256 amount = contributionOf[goalId][msg.sender];
        if (amount == 0) revert NothingToRefund();
        contributionOf[goalId][msg.sender] = 0;
        g.raised -= amount;
        (bool ok, ) = msg.sender.call{value: amount}("");
        if (!ok) revert TransferFailed();
        emit GoalRefundClaimed(goalId, msg.sender, amount);
    }

    // ------------------------------------------------------------------ views

    function creatorCount() external view returns (uint256) {
        return _handles.length;
    }

    function getHandles(uint256 offset, uint256 limit) external view returns (string[] memory page) {
        uint256 total = _handles.length;
        if (offset >= total) return new string[](0);
        uint256 end = offset + limit > total ? total : offset + limit;
        page = new string[](end - offset);
        for (uint256 i = offset; i < end; i++) {
            page[i - offset] = _handles[i];
        }
    }

    function getCreator(string calldata handle) external view returns (Creator memory) {
        Creator memory c = _creators[keccak256(bytes(handle))];
        if (!c.exists) revert CreatorNotFound();
        return c;
    }

    function creatorExists(string calldata handle) external view returns (bool) {
        return _creators[keccak256(bytes(handle))].exists;
    }

    function handleOf(address creator) external view returns (string memory) {
        bytes32 key = _handleKeyOf[creator];
        if (key == bytes32(0)) return "";
        return _creators[key].handle;
    }

    function getTier(string calldata handle, uint8 tierIndex) external view returns (Tier memory) {
        if (tierIndex >= MAX_TIERS) revert InvalidTier();
        return _tiers[keccak256(bytes(handle))][tierIndex];
    }

    function getTiers(string calldata handle) external view returns (Tier[3] memory) {
        return _tiers[keccak256(bytes(handle))];
    }

    function goalCount() external view returns (uint256) {
        return _goals.length;
    }

    function getGoal(uint256 goalId) external view returns (Goal memory) {
        return _goal(goalId);
    }

    function isSupporter(string calldata handle, address supporter) external view returns (bool) {
        return _isSupporter[keccak256(bytes(handle))][supporter];
    }

    // --------------------------------------------------------------- internal

    function _goal(uint256 goalId) internal view returns (Goal storage) {
        if (goalId >= _goals.length) revert GoalNotFound();
        return _goals[goalId];
    }

    function _validateAndKey(string calldata handle) internal pure returns (bytes32) {
        bytes memory h = bytes(handle);
        if (h.length < 3 || h.length > 24) revert InvalidHandle();
        for (uint256 i = 0; i < h.length; i++) {
            bytes1 ch = h[i];
            bool ok = (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch == "_";
            if (!ok) revert InvalidHandle();
        }
        return keccak256(h);
    }

    function _validateProfile(string calldata displayName, string calldata bio, string calldata category)
        internal
        pure
    {
        if (bytes(displayName).length == 0 || bytes(displayName).length > 64) revert InvalidHandle();
        if (bytes(bio).length > 280) revert MessageTooLong();
        if (bytes(category).length == 0 || bytes(category).length > 32) revert InvalidHandle();
    }
}
