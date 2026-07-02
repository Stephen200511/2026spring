// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.28;

contract CrowdFunding {
    struct Project {
        uint256 id;
        string name;
        string description;
        uint256 goalAmount;
        uint256 raisedAmount;
        uint256 deadline;
        address creator;
        bool closed;
        uint256 earlyDonorLimit;
        uint256 earlyDonorReward;
        uint256 earlyDonorCount;
        bool creatorPaid;
    }

    struct Donation {
        address donor;
        uint256 amount;
        uint256 timestamp;
    }

    uint256 private _nextId = 1;
    mapping(uint256 => Project) private _projects;
    uint256[] private _projectIds;

    mapping(uint256 => Donation[]) private _donations;
    mapping(uint256 => mapping(address => uint256)) private _donorTotal;
    mapping(uint256 => address[]) private _projectDonors;

    mapping(uint256 => mapping(address => bool)) private _isEarlyDonor;
    mapping(uint256 => mapping(address => bool)) private _earlyRewardClaimed;

    mapping(address => uint256) private _pendingWithdrawals;
    address[] private _pendingAddresses;
    mapping(address => bool) private _inPendingList;

    address public owner;

    uint256 private constant _NOT_ENTERED = 1;
    uint256 private constant _ENTERED = 2;
    uint256 private _lockStatus = _NOT_ENTERED;

    modifier nonReentrant() {
        require(_lockStatus != _ENTERED, "reentrant call");
        _lockStatus = _ENTERED;
        _;
        _lockStatus = _NOT_ENTERED;
    }

    constructor() {
        owner = msg.sender;
    }

    receive() external payable {}

    event ProjectCreated(
        uint256 indexed id,
        string name,
        string description,
        uint256 goalAmount,
        uint256 deadline,
        address indexed creator
    );

    event Donated(uint256 indexed projectId, address indexed donor, uint256 amount);
    event Refunded(uint256 indexed projectId, address indexed donor, uint256 amount);
    event Withdrawn(uint256 indexed projectId, address indexed creator, uint256 amount);
    event ProjectClosed(uint256 indexed projectId, bool succeeded);
    event EarlyDonorQualified(uint256 indexed projectId, address indexed donor);
    event EarlyDonorRewardClaimed(uint256 indexed projectId, address indexed donor, uint256 amount);

    function _addPending(address account) private {
        if (!_inPendingList[account]) {
            _inPendingList[account] = true;
            _pendingAddresses.push(account);
        }
    }

    // ============ Pull Pattern Withdrawal ============

    function withdrawPending() external nonReentrant {
        uint256 amount = _pendingWithdrawals[msg.sender];
        require(amount > 0, "nothing to withdraw");
        _pendingWithdrawals[msg.sender] = 0;
        payable(msg.sender).transfer(amount);
    }

    function pendingWithdrawal(address account) external view returns (uint256) {
        return _pendingWithdrawals[account];
    }

    // ============ Emergency Recovery ============

    function recoverStuckETH(address to, uint256 amount) external {
        require(msg.sender == owner, "only owner");
        require(to != address(0), "invalid address");
        uint256 tracked = _totalTrackedETH();
        uint256 balance = address(this).balance;
        require(balance >= tracked + amount, "amount exceeds recoverable");
        payable(to).transfer(amount);
    }

    function _totalTrackedETH() private view returns (uint256 total) {
        for (uint256 i = 1; i < _nextId; i++) {
            Project storage p = _projects[i];
            if (p.creator == address(0)) continue;
            if (!p.closed) {
                total += p.raisedAmount;
            } else if (p.raisedAmount >= p.goalAmount) {
                if (!p.creatorPaid) {
                    uint256 rewardReserve = p.earlyDonorLimit * p.earlyDonorReward;
                    uint256 creatorShare = p.raisedAmount > rewardReserve ? p.raisedAmount - rewardReserve : 0;
                    total += creatorShare;
                }
                uint256 claimed = 0;
                for (uint256 j = 0; j < p.earlyDonorCount; j++) {
                    if (_earlyRewardClaimed[i][_projectDonors[i][j]]) {
                        claimed += p.earlyDonorReward;
                    }
                }
                uint256 rewardReserve = p.earlyDonorLimit * p.earlyDonorReward;
                total += rewardReserve - claimed;
            } else {
                total += p.raisedAmount;
            }
        }
        total += _totalPending();
    }

    function _totalPending() private view returns (uint256 total) {
        for (uint256 i = 0; i < _pendingAddresses.length; i++) {
            total += _pendingWithdrawals[_pendingAddresses[i]];
        }
    }

    // ============ Project Creation ============

    function createProject(
        string calldata name,
        string calldata description,
        uint256 goalAmount,
        uint256 deadline,
        uint256 earlyDonorLimit,
        uint256 earlyDonorReward
    ) external returns (uint256) {
        require(bytes(name).length > 0, "name must not be empty");
        require(goalAmount > 0, "goal amount must be greater than 0");
        require(deadline > block.timestamp, "deadline must be in the future");
        require(earlyDonorLimit * earlyDonorReward <= goalAmount, "reward exceeds goal");

        uint256 id = _nextId++;

        _projects[id] = Project({
            id: id,
            name: name,
            description: description,
            goalAmount: goalAmount,
            raisedAmount: 0,
            deadline: deadline,
            creator: msg.sender,
            closed: false,
            earlyDonorLimit: earlyDonorLimit,
            earlyDonorReward: earlyDonorReward,
            earlyDonorCount: 0,
            creatorPaid: false
        });

        _projectIds.push(id);

        emit ProjectCreated(id, name, description, goalAmount, deadline, msg.sender);
        return id;
    }

    // ============ Donation ============

    function donate(uint256 projectId) external payable nonReentrant {
        Project storage project = _projects[projectId];
        require(project.creator != address(0), "project does not exist");
        require(!project.closed, "project is closed");
        require(block.timestamp < project.deadline, "project has ended");
        require(project.raisedAmount < project.goalAmount, "goal already reached");
        require(msg.value > 0, "donation must be greater than 0");

        bool isFirstDonation = _donorTotal[projectId][msg.sender] == 0;

        uint256 remaining = project.goalAmount - project.raisedAmount;
        uint256 actual = msg.value > remaining ? remaining : msg.value;

        project.raisedAmount += actual;

        if (isFirstDonation) {
            _projectDonors[projectId].push(msg.sender);
            if (project.earlyDonorLimit > 0
                && project.earlyDonorCount < project.earlyDonorLimit
                && !_isEarlyDonor[projectId][msg.sender]) {
                _isEarlyDonor[projectId][msg.sender] = true;
                project.earlyDonorCount++;
                emit EarlyDonorQualified(projectId, msg.sender);
            }
        }

        _donations[projectId].push(Donation({
            donor: msg.sender,
            amount: actual,
            timestamp: block.timestamp
        }));
        _donorTotal[projectId][msg.sender] += actual;

        emit Donated(projectId, msg.sender, actual);

        if (actual < msg.value) {
            _pendingWithdrawals[msg.sender] += msg.value - actual;
            _addPending(msg.sender);
        }
    }

    // ============ Claim Early Donor Reward ============

    function claimEarlyDonorReward(uint256 projectId) external nonReentrant {
        Project storage project = _projects[projectId];
        require(project.creator != address(0), "project does not exist");
        require(project.closed, "project not closed yet");
        require(project.raisedAmount >= project.goalAmount, "goal not reached");
        require(_isEarlyDonor[projectId][msg.sender], "not an early donor");
        require(!_earlyRewardClaimed[projectId][msg.sender], "already claimed");

        _earlyRewardClaimed[projectId][msg.sender] = true;

        _pendingWithdrawals[msg.sender] += project.earlyDonorReward;
        _addPending(msg.sender);

        emit EarlyDonorRewardClaimed(projectId, msg.sender, project.earlyDonorReward);
    }

    // ============ Close Project ============

    function closeProject(uint256 projectId) external nonReentrant {
        Project storage project = _projects[projectId];
        require(project.creator != address(0), "project does not exist");
        require(block.timestamp >= project.deadline || project.raisedAmount >= project.goalAmount, "deadline not reached and goal not met");
        require(!project.closed, "project already closed");

        project.closed = true;

        if (project.raisedAmount >= project.goalAmount) {
            project.creatorPaid = true;
            uint256 rewardReserve = project.earlyDonorLimit * project.earlyDonorReward;
            uint256 creatorShare = project.raisedAmount > rewardReserve ? project.raisedAmount - rewardReserve : 0;
            _pendingWithdrawals[project.creator] += creatorShare;
            _addPending(project.creator);
            emit Withdrawn(projectId, project.creator, creatorShare);
            emit ProjectClosed(projectId, true);
        } else {
            emit ProjectClosed(projectId, false);
        }
    }

    // ============ Refund ============

    function refund(uint256 projectId) external nonReentrant {
        Project storage project = _projects[projectId];
        require(project.creator != address(0), "project does not exist");
        require(project.closed, "project not closed yet");
        require(project.raisedAmount < project.goalAmount, "goal was reached, no refund");

        uint256 amount = _donorTotal[projectId][msg.sender];
        require(amount > 0, "no donations to refund");

        _donorTotal[projectId][msg.sender] = 0;
        project.raisedAmount -= amount;

        _pendingWithdrawals[msg.sender] += amount;
        _addPending(msg.sender);

        emit Refunded(projectId, msg.sender, amount);
    }

    // ============ View Functions ============

    function getProject(uint256 id) external view returns (Project memory) {
        require(_projects[id].creator != address(0), "project does not exist");
        return _projects[id];
    }

    function projectCount() external view returns (uint256) {
        return _nextId - 1;
    }

    function isEarlyDonor(uint256 projectId, address donor) external view returns (bool) {
        return _isEarlyDonor[projectId][donor];
    }

    function hasClaimedEarlyReward(uint256 projectId, address donor) external view returns (bool) {
        return _earlyRewardClaimed[projectId][donor];
    }

    function getRemainingEarlyDonorSlots(uint256 projectId) external view returns (uint256) {
        Project storage project = _projects[projectId];
        if (project.earlyDonorCount >= project.earlyDonorLimit) return 0;
        return project.earlyDonorLimit - project.earlyDonorCount;
    }

    function isProjectOngoing(uint256 projectId) public view returns (bool) {
        Project storage project = _projects[projectId];
        return project.creator != address(0)
            && !project.closed
            && block.timestamp < project.deadline
            && project.raisedAmount < project.goalAmount;
    }

    function getOngoingProjects(uint256 offset, uint256 limit) external view returns (Project[] memory, uint256 total) {
        uint256 count = 0;
        uint256 startIdx = 0;
        uint256 endIdx = 0;
        for (uint256 i = 0; i < _projectIds.length; i++) {
            if (isProjectOngoing(_projectIds[i])) {
                if (count == offset) startIdx = i;
                count++;
                if (count == offset + limit) { endIdx = i + 1; break; }
            }
        }
        if (endIdx == 0) endIdx = _projectIds.length;
        total = count;
        uint256 size = count > offset ? (count - offset > limit ? limit : count - offset) : 0;
        Project[] memory result = new Project[](size);
        uint256 idx = 0;
        for (uint256 i = startIdx; i < endIdx && idx < size; i++) {
            if (isProjectOngoing(_projectIds[i])) { result[idx++] = _projects[_projectIds[i]]; }
        }
        return (result, total);
    }

    function getEndedProjects(uint256 offset, uint256 limit) external view returns (Project[] memory, uint256 total) {
        uint256 count = 0;
        uint256 startIdx = 0;
        uint256 endIdx = 0;
        for (uint256 i = 0; i < _projectIds.length; i++) {
            if (!isProjectOngoing(_projectIds[i])) {
                if (count == offset) startIdx = i;
                count++;
                if (count == offset + limit) { endIdx = i + 1; break; }
            }
        }
        if (endIdx == 0) endIdx = _projectIds.length;
        total = count;
        uint256 size = count > offset ? (count - offset > limit ? limit : count - offset) : 0;
        Project[] memory result = new Project[](size);
        uint256 idx = 0;
        for (uint256 i = startIdx; i < endIdx && idx < size; i++) {
            if (!isProjectOngoing(_projectIds[i])) { result[idx++] = _projects[_projectIds[i]]; }
        }
        return (result, total);
    }

    function getDonorTotal(uint256 projectId, address donor) external view returns (uint256) {
        return _donorTotal[projectId][donor];
    }

    function getDonations(uint256 projectId, uint256 offset, uint256 limit) external view returns (Donation[] memory donations, uint256 total) {
        Donation[] storage all = _donations[projectId];
        total = all.length;
        uint256 end = offset + limit > total ? total : offset + limit;
        uint256 size = end > offset ? end - offset : 0;
        donations = new Donation[](size);
        for (uint256 i = 0; i < size; i++) { donations[i] = all[offset + i]; }
        return (donations, total);
    }

    function getProjectDonors(uint256 projectId, uint256 offset, uint256 limit) external view returns (address[] memory donors, uint256[] memory amounts, uint256 total) {
        address[] storage all = _projectDonors[projectId];
        total = all.length;
        uint256 end = offset + limit > total ? total : offset + limit;
        uint256 size = end > offset ? end - offset : 0;
        donors = new address[](size);
        amounts = new uint256[](size);
        for (uint256 i = 0; i < size; i++) {
            donors[i] = all[offset + i];
            amounts[i] = _donorTotal[projectId][all[offset + i]];
        }
        return (donors, amounts, total);
    }
}
