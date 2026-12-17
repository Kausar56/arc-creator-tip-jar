// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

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
///      - A funded goal must be withdrawn within WITHDRAW_GRACE after its
///        deadline. After that, contributors can refund instead, so escrowed
///        funds can never sit locked forever behind a lost creator key.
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
    address public pendingOwner;
    bool public paused;

    uint256 public constant MAX_TIERS = 3;
    uint256 public constant MAX_GOAL_DURATION = 180 days;
    uint256 public constant MAX_MESSAGE_BYTES = 280;
    /// @notice After a funded goal's deadline, the creator has this long to
    ///         withdraw before contributors may claim refunds instead.
    uint256 public constant WITHDRAW_GRACE = 90 days;

    mapping(bytes32 => Creator) private _creators; // keccak256(handle) => creator
    mapping(address => bytes32) private _handleKeyOf; // creator address => handle key
    string[] private _handles;

    mapping(bytes32 => Tier[3]) private _tiers;
    mapping(bytes32 => mapping(address => uint256)) public membershipExpiry;
    mapping(bytes32 => mapping(address => uint8)) public membershipTier;

    mapping(bytes32 => mapping(address => bool)) private _isSupporter;
    mapping(bytes32 => mapping(address => uint256)) public supporterTotal;

    Goal[] private _goals;
    mapping(bytes32 => uint256[]) private _goalIdsOf;
    mapping(uint256 => mapping(address => uint256)) public contributionOf;

    uint256 private _reentrancyStatus = 1;

    // ----------------------------------------------------------------- events

    event CreatorRegistered(address indexed creator, string handle, string displayName, string category);
    event CreatorProfileUpdated(address indexed creator, string handle, string displayName, string category);
    event PayoutAddressUpdated(string handle, address indexed previousPayout, address indexed newPayout);
    // handleKey is indexed for filtering; the plain handle rides along in the
    // data so indexers and the app never have to reverse a hash.
    event TipSent(bytes32 indexed handleKey, string handle, address indexed from, address indexed to, uint256 amount, string message);
    event TierConfigured(bytes32 indexed handleKey, string handle, uint8 tierIndex, string name, uint256 price, uint32 durationDays, bool active);
    event MembershipPurchased(bytes32 indexed handleKey, string handle, address indexed member, uint8 tierIndex, uint256 price, uint256 newExpiry);
    event GoalCreated(uint256 indexed goalId, bytes32 indexed handleKey, string handle, address indexed creator, string title, uint256 target, uint64 deadline);
    event GoalContribution(uint256 indexed goalId, address indexed contributor, uint256 amount, uint256 totalRaised);
    event GoalWithdrawn(uint256 indexed goalId, address indexed creator, uint256 amount);
    event GoalCancelled(uint256 indexed goalId, address indexed creator);
    event GoalRefundClaimed(uint256 indexed goalId, address indexed contributor, uint256 amount);
    event Paused(bool paused);
    event OwnershipTransferStarted(address indexed currentOwner, address indexed pendingOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    // ----------------------------------------------------------------- errors

    error NotOwner();
    error ContractPaused();
    error ReentrantCall();
    error InvalidHandle();
    error ReservedHandle();
    error InvalidProfile();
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
    error InvalidGoalTitle();
    error SelfSupport();
    error NotPendingOwner();
    error WithdrawWindowClosed();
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

    /// @notice Start an ownership transfer. The new owner must accept it, so
    ///         a typo can never hand the pause switch to a dead address.
    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        pendingOwner = newOwner;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function acceptOwnership() external {
        if (msg.sender != pendingOwner) revert NotPendingOwner();
        emit OwnershipTransferred(owner, msg.sender);
        owner = msg.sender;
        pendingOwner = address(0);
    }

    function cancelOwnershipTransfer() external onlyOwner {
        pendingOwner = address(0);
        emit OwnershipTransferStarted(owner, address(0));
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
        emit CreatorProfileUpdated(msg.sender, c.handle, displayName, category);
    }

    /// @notice Point future tips and membership payments at a new wallet
    ///         (for example a cold wallet). Past payments are unaffected.
    function setPayoutAddress(address newPayout) external {
        bytes32 key = _handleKeyOf[msg.sender];
        if (key == bytes32(0)) revert CreatorNotFound();
        if (newPayout == address(0) || newPayout == address(this)) revert ZeroAddress();
        Creator storage c = _creators[key];
        address previous = c.payout;
        c.payout = newPayout;
        emit PayoutAddressUpdated(c.handle, previous, newPayout);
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
        // Self-tips would inflate stats and rankings for the cost of gas.
        if (msg.sender == c.payout || _handleKeyOf[msg.sender] == key) revert SelfSupport();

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
        emit TipSent(key, handle, msg.sender, c.payout, msg.value, message);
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
        emit TierConfigured(key, _creators[key].handle, tierIndex, name, price, durationDays, active);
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
        if (msg.sender == c.payout || _handleKeyOf[msg.sender] == key) revert SelfSupport();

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
        emit MembershipPurchased(key, handle, msg.sender, tierIndex, msg.value, newExpiry);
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
        if (_isBlank(title) || bytes(title).length > 120) revert InvalidGoalTitle();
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
        _goalIdsOf[key].push(goalId);
        emit GoalCreated(goalId, key, _creators[key].handle, msg.sender, title, target, deadline);
    }

    /// @notice Contribute to a goal. Funds are escrowed until the goal is
    ///         funded (creator withdraws) or fails (you claim a refund).
    function contribute(uint256 goalId) external payable whenNotPaused nonReentrant {
        if (msg.value == 0) revert InvalidAmount();
        Goal storage g = _goal(goalId);
        if (g.withdrawn || g.cancelled || block.timestamp >= g.deadline) revert GoalClosed();
        // A creator funding their own goal could fake a funded target.
        if (msg.sender == g.creator) revert SelfSupport();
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
        if (block.timestamp > uint256(g.deadline) + WITHDRAW_GRACE) {
            revert WithdrawWindowClosed();
        }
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

    /// @notice Claim a full refund from a cancelled goal, a goal whose
    ///         deadline passed below target, or a funded goal the creator
    ///         left unclaimed past the withdraw grace period.
    /// @dev Available even while paused.
    function claimRefund(uint256 goalId) external nonReentrant {
        Goal storage g = _goal(goalId);
        bool failed = block.timestamp >= g.deadline && g.raised < g.target;
        bool unclaimed = block.timestamp > uint256(g.deadline) + WITHDRAW_GRACE;
        if (!g.cancelled && !failed && !unclaimed) revert GoalNotRefundable();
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
        if (offset >= total || limit == 0) return new string[](0);
        if (limit > 200) limit = 200;
        uint256 end = offset + limit > total ? total : offset + limit;
        page = new string[](end - offset);
        for (uint256 i = offset; i < end; i++) {
            page[i - offset] = _handles[i];
        }
    }

    /// @notice One page of full creator profiles, so the app needs a single
    ///         read per page instead of one read per creator.
    function getCreators(uint256 offset, uint256 limit)
        external
        view
        returns (Creator[] memory page)
    {
        uint256 total = _handles.length;
        if (offset >= total || limit == 0) return new Creator[](0);
        if (limit > 100) limit = 100;
        uint256 end = offset + limit > total ? total : offset + limit;
        page = new Creator[](end - offset);
        for (uint256 i = offset; i < end; i++) {
            page[i - offset] = _creators[keccak256(bytes(_handles[i]))];
        }
    }

    /// @notice Every goal id a creator has made, oldest first. Lets the app
    ///         find goals (including refundable ones) without scanning logs.
    function getCreatorGoalIds(string calldata handle) external view returns (uint256[] memory) {
        return _goalIdsOf[keccak256(bytes(handle))];
    }

    function membershipExpiryOf(string calldata handle, address member)
        external
        view
        returns (uint256)
    {
        return membershipExpiry[keccak256(bytes(handle))][member];
    }

    function supporterTotalOf(string calldata handle, address supporter)
        external
        view
        returns (uint256)
    {
        return supporterTotal[keccak256(bytes(handle))][supporter];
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
        // Must start with a letter: digit/underscore handles read like
        // throwaway or impersonation accounts.
        if (h[0] < "a" || h[0] > "z") revert InvalidHandle();
        for (uint256 i = 1; i < h.length; i++) {
            bytes1 ch = h[i];
            bool ok = (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch == "_";
            if (!ok) revert InvalidHandle();
        }
        bytes32 key = keccak256(h);
        // Names that would let someone pose as the platform or the chain.
        if (
            key == keccak256("admin") || key == keccak256("support") ||
            key == keccak256("official") || key == keccak256("jarful") ||
            key == keccak256("arc") || key == keccak256("circle") ||
            key == keccak256("moderator") || key == keccak256("team") ||
            key == keccak256("help") || key == keccak256("system")
        ) revert ReservedHandle();
        return key;
    }

    function _isBlank(string calldata value) internal pure returns (bool) {
        bytes memory b = bytes(value);
        for (uint256 i = 0; i < b.length; i++) {
            if (b[i] != " " && b[i] != "\t" && b[i] != "\n" && b[i] != "\r") return false;
        }
        return true;
    }

    function _validateProfile(string calldata displayName, string calldata bio, string calldata category)
        internal
        pure
    {
        // Lengths are byte lengths; the app counts bytes too, so non-ASCII
        // names get the same limit in the UI as onchain.
        if (_isBlank(displayName) || bytes(displayName).length > 64) revert InvalidProfile();
        if (bytes(bio).length > 280) revert MessageTooLong();
        if (_isBlank(category) || bytes(category).length > 32) revert InvalidProfile();
    }
}
