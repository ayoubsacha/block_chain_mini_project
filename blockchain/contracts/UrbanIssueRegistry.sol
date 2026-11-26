// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

contract UrbanIssueRegistry is AccessControl {
    bytes32 public constant MUNICIPALITY_ROLE = keccak256("MUNICIPALITY_ROLE");
    bytes32 public constant TEAM_ROLE = keccak256("TEAM_ROLE");
    uint256 public constant MAX_BATCH_SIZE = 10;
    uint256 public constant MAX_PAGE_SIZE = 50;
    uint256 public constant MIN_REPORT_DATE = 946684800; // 2000-01-01 UTC
    uint256 public constant MAX_LOCATION_LENGTH = 120;
    uint256 public constant MAX_DESCRIPTION_LENGTH = 600;
    uint256 public constant MAX_LABEL_LENGTH = 64;
    uint256 public constant MAX_EXTERNAL_ID_LENGTH = 40;
    uint256 public constant MAX_COMMENT_LENGTH = 400;

    enum IssueType { StreetLight, RoadDamage, WasteCollection, WaterLeak, SewerSystem, TrafficSignal, PublicInfrastructure, Other }
    enum Priority { Low, Medium, High, Critical }
    enum Status { Reported, Assigned, InProgress, Resolved, Closed }
    enum Action { Created, Imported, TeamAssigned, StatusUpdated, CommentAdded }

    struct Issue {
        uint256 id;
        string externalIssueId;
        IssueType issueType;
        string location;
        string description;
        uint64 reportDate;
        uint64 createdAt;
        Priority priority;
        address reporter;
        string reportedByLabel;
        address assignedTeam;
        string suggestedTeamLabel;
        Status status;
    }

    struct ReportInput {
        IssueType issueType;
        string location;
        string description;
        uint64 reportDate;
        Priority priority;
    }

    struct ImportInput {
        string externalIssueId;
        ReportInput report;
        string reportedByLabel;
        string suggestedTeamLabel;
        Status initialStatus;
    }

    struct HistoryEntry {
        uint256 index;
        Action action;
        uint64 timestamp;
        address actor;
        bool hasPreviousStatus;
        Status previousStatus;
        Status newStatus;
        address assignedTeam;
        string comment;
    }

    struct Team {
        address wallet;
        string name;
        bool active;
    }

    mapping(uint256 => Issue) private issues;
    mapping(bytes32 => uint256) private externalIds;
    mapping(uint256 => HistoryEntry[]) private histories;
    mapping(address => string) private teamNames;
    address[] private teamWallets;
    uint256 private issueCount;
    uint256 private adminCount;

    error IssueNotFound(uint256 id);
    error ExternalIdNotFound(string externalId);
    error InvalidField(string field);
    error InvalidExternalId(string externalId);
    error DuplicateExternalId(string externalId);
    error InvalidPageSize(uint256 size);
    error InvalidBatchSize(uint256 size);
    error InvalidTransition(Status currentStatus, Status requestedStatus);
    error InvalidInitialStatus(Status status);
    error UnauthorizedIntervention(address actor, uint256 id);
    error TeamInactive(address team);
    error TeamAlreadyRegistered(address team);
    error TeamNotRegistered(address team);
    error InvalidWallet();
    error LastAdministrator();
    error UnsupportedRole(bytes32 role);

    event IssueCreated(uint256 indexed issueId, uint256 indexed historyIndex, address indexed actor, string externalIssueId);
    event TeamAssigned(uint256 indexed issueId, uint256 indexed historyIndex, address indexed team, address actor);
    event IssueStatusUpdated(uint256 indexed issueId, uint256 indexed historyIndex, address indexed actor, Status previousStatus, Status newStatus);
    event InterventionCommentAdded(uint256 indexed issueId, uint256 indexed historyIndex, address indexed actor);
    event IssuesImported(address indexed actor, uint256 indexed firstIssueId, uint256 count);
    event TeamRegistered(address indexed team, address indexed actor, string name);
    event IssueHistoryRecorded(uint256 indexed issueId, uint256 indexed historyIndex, address indexed actor, Action action, bool hasPreviousStatus, Status previousStatus, Status newStatus, address assignedTeam, string comment);

    constructor(address administrator) {
        if (administrator == address(0)) revert InvalidWallet();
        _grantRole(DEFAULT_ADMIN_ROLE, administrator);
    }

    function createIssue(ReportInput calldata report) external returns (uint256) {
        return _create(report, "", "", "", Action.Created);
    }

    function getIssue(uint256 id) external view returns (Issue memory) {
        return _getIssue(id);
    }

    function getIssueCount() external view returns (uint256) {
        return issueCount;
    }

    function getIssues(uint256 offset, uint256 limit) external view returns (Issue[] memory page) {
        page = new Issue[](_pageLength(issueCount, offset, limit));
        for (uint256 i; i < page.length; ++i) page[i] = issues[offset + i + 1];
    }

    function lookupExternalId(string calldata externalId) public view returns (uint256) {
        return externalIds[keccak256(bytes(externalId))];
    }

    function getIssueByExternalId(string calldata externalId) external view returns (Issue memory) {
        uint256 id = lookupExternalId(externalId);
        if (id == 0) revert ExternalIdNotFound(externalId);
        return issues[id];
    }

    function assignTeam(uint256 id, address team) external onlyRole(MUNICIPALITY_ROLE) {
        Issue storage issue = _getIssue(id);
        Status before = issue.status;
        if (before != Status.Reported) revert InvalidTransition(before, Status.Assigned);
        if (!hasRole(TEAM_ROLE, team)) revert TeamInactive(team);
        issue.assignedTeam = team;
        issue.status = Status.Assigned;
        emit TeamAssigned(id, _record(issue, Action.TeamAssigned, true, before, ""), team, msg.sender);
    }

    function updateStatus(uint256 id, Status next, string calldata comment) external {
        Issue storage issue = _getIssue(id);
        Status before = issue.status;
        if (next == Status.Closed) _checkRole(MUNICIPALITY_ROLE);
        else _requireOperator(issue);

        if (
            (before != Status.Assigned || next != Status.InProgress) &&
            (before != Status.InProgress || next != Status.Resolved) &&
            (before != Status.Resolved || next != Status.Closed)
        ) revert InvalidTransition(before, next);

        _validateText(bytes(comment), MAX_COMMENT_LENGTH, next != Status.InProgress, "comment");
        issue.status = next;
        emit IssueStatusUpdated(id, _record(issue, Action.StatusUpdated, true, before, comment), msg.sender, before, next);
    }

    function addInterventionComment(uint256 id, string calldata comment) external {
        Issue storage issue = _getIssue(id);
        _requireOperator(issue);
        if (issue.status == Status.Reported || issue.status == Status.Closed) {
            revert InvalidTransition(issue.status, issue.status);
        }
        _validateText(bytes(comment), MAX_COMMENT_LENGTH, true, "comment");
        emit InterventionCommentAdded(id, _record(issue, Action.CommentAdded, true, issue.status, comment), msg.sender);
    }

    function getIssueHistoryCount(uint256 id) external view returns (uint256) {
        _getIssue(id);
        return histories[id].length;
    }

    function getIssueHistory(uint256 id, uint256 offset, uint256 limit) external view returns (HistoryEntry[] memory page) {
        _getIssue(id);
        HistoryEntry[] storage history = histories[id];
        page = new HistoryEntry[](_pageLength(history.length, offset, limit));
        for (uint256 i; i < page.length; ++i) page[i] = history[offset + i];
    }

    function importIssues(ImportInput[] calldata records) external onlyRole(MUNICIPALITY_ROLE) returns (uint256 firstIssueId) {
        uint256 length = records.length;
        if (length == 0 || length > MAX_BATCH_SIZE) revert InvalidBatchSize(length);
        firstIssueId = issueCount + 1;
        for (uint256 i; i < length; ++i) {
            ImportInput calldata item = records[i];
            if (item.initialStatus != Status.Reported) revert InvalidInitialStatus(item.initialStatus);
            bytes32 key = _validateExternalId(item.externalIssueId);
            if (externalIds[key] != 0) revert DuplicateExternalId(item.externalIssueId);
            externalIds[key] = _create(item.report, item.externalIssueId, item.reportedByLabel, item.suggestedTeamLabel, Action.Imported);
        }
        emit IssuesImported(msg.sender, firstIssueId, length);
    }

    function registerTeam(address wallet, string calldata name) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (wallet == address(0)) revert InvalidWallet();
        if (bytes(teamNames[wallet]).length != 0) revert TeamAlreadyRegistered(wallet);
        _validateText(bytes(name), MAX_LABEL_LENGTH, true, "teamName");
        teamNames[wallet] = name;
        teamWallets.push(wallet);
        _grantRole(TEAM_ROLE, wallet);
        emit TeamRegistered(wallet, msg.sender, name);
    }

    function getTeamCount() external view returns (uint256) {
        return teamWallets.length;
    }

    function getTeams(uint256 offset, uint256 limit) external view returns (Team[] memory page) {
        page = new Team[](_pageLength(teamWallets.length, offset, limit));
        for (uint256 i; i < page.length; ++i) {
            address wallet = teamWallets[offset + i];
            page[i] = Team(wallet, teamNames[wallet], hasRole(TEAM_ROLE, wallet));
        }
    }

    function grantRole(bytes32 role, address account) public override onlyRole(getRoleAdmin(role)) {
        if (account == address(0)) revert InvalidWallet();
        if (role == TEAM_ROLE && bytes(teamNames[account]).length == 0) revert TeamNotRegistered(account);
        if (role != DEFAULT_ADMIN_ROLE && role != MUNICIPALITY_ROLE && role != TEAM_ROLE) revert UnsupportedRole(role);
        _grantRole(role, account);
    }

    function _grantRole(bytes32 role, address account) internal override returns (bool changed) {
        changed = super._grantRole(role, account);
        if (changed && role == DEFAULT_ADMIN_ROLE) ++adminCount;
    }

    function _revokeRole(bytes32 role, address account) internal override returns (bool changed) {
        changed = super._revokeRole(role, account);
        if (changed && role == DEFAULT_ADMIN_ROLE) {
            if (adminCount == 1) revert LastAdministrator();
            --adminCount;
        }
    }

    function _create(ReportInput calldata report, string memory externalId, string memory reportedBy, string memory suggestedTeam, Action action) private returns (uint256 id) {
        _validateText(bytes(report.location), MAX_LOCATION_LENGTH, true, "location");
        _validateText(bytes(report.description), MAX_DESCRIPTION_LENGTH, true, "description");
        _validateText(bytes(reportedBy), MAX_LABEL_LENGTH, false, "reportedBy");
        _validateText(bytes(suggestedTeam), MAX_LABEL_LENGTH, false, "assignedTo");
        if (report.reportDate < MIN_REPORT_DATE || report.reportDate > block.timestamp) revert InvalidField("reportDate");

        id = ++issueCount;
        Issue storage issue = issues[id];
        issue.id = id;
        issue.externalIssueId = externalId;
        issue.issueType = report.issueType;
        issue.location = report.location;
        issue.description = report.description;
        issue.reportDate = report.reportDate;
        issue.createdAt = uint64(block.timestamp);
        issue.priority = report.priority;
        issue.reporter = msg.sender;
        issue.reportedByLabel = reportedBy;
        issue.suggestedTeamLabel = suggestedTeam;
        emit IssueCreated(id, _record(issue, action, false, Status.Reported, ""), msg.sender, externalId);
    }

    function _record(Issue storage issue, Action action, bool hasPrevious, Status before, string memory comment) private returns (uint256 index) {
        HistoryEntry[] storage history = histories[issue.id];
        index = history.length;
        history.push(HistoryEntry(index, action, uint64(block.timestamp), msg.sender, hasPrevious, before, issue.status, issue.assignedTeam, comment));
        emit IssueHistoryRecorded(issue.id, index, msg.sender, action, hasPrevious, before, issue.status, issue.assignedTeam, comment);
    }

    function _getIssue(uint256 id) private view returns (Issue storage issue) {
        issue = issues[id];
        if (issue.id == 0) revert IssueNotFound(id);
    }

    function _requireOperator(Issue storage issue) private view {
        bool assignedOperator = msg.sender == issue.assignedTeam && hasRole(TEAM_ROLE, msg.sender);
        if (!hasRole(MUNICIPALITY_ROLE, msg.sender) && !assignedOperator) {
            revert UnauthorizedIntervention(msg.sender, issue.id);
        }
    }

    function _pageLength(uint256 total, uint256 offset, uint256 limit) private pure returns (uint256) {
        if (limit == 0 || limit > MAX_PAGE_SIZE) revert InvalidPageSize(limit);
        if (offset >= total) return 0;
        uint256 remaining = total - offset;
        return limit < remaining ? limit : remaining;
    }

    function _validateText(bytes memory value, uint256 maximum, bool required, string memory field) private pure {
        uint256 length = value.length;
        if (length > maximum) revert InvalidField(field);
        if (!required && length == 0) return;
        bool hasContent;
        for (uint256 offset; offset < length;) {
            (uint32 codePoint, uint256 width) = _decodeUtf8(value, offset);
            if (width == 0) revert InvalidField(field);
            offset += width;
            if (!_isWhitespace(codePoint)) hasContent = true;
        }
        if (!hasContent) revert InvalidField(field);
    }

    function _decodeUtf8(bytes memory value, uint256 offset) private pure returns (uint32 codePoint, uint256 width) {
        uint8 first = uint8(value[offset]);
        if (first < 0x80) return (first, 1);
        uint32 minimum;
        if (first >= 0xC2 && first <= 0xDF) {
            (codePoint, width, minimum) = (first & 0x1F, 2, 0x80);
        } else if (first >= 0xE0 && first <= 0xEF) {
            (codePoint, width, minimum) = (first & 0x0F, 3, 0x800);
        } else if (first >= 0xF0 && first <= 0xF4) {
            (codePoint, width, minimum) = (first & 0x07, 4, 0x10000);
        } else return (0, 0);

        if (offset + width > value.length) return (0, 0);
        for (uint256 i = 1; i < width; ++i) {
            uint8 continuation = uint8(value[offset + i]);
            if (continuation < 0x80 || continuation > 0xBF) return (0, 0);
            codePoint = (codePoint << 6) | (continuation & 0x3F);
        }
        if (codePoint < minimum || codePoint > 0x10FFFF || (codePoint >= 0xD800 && codePoint <= 0xDFFF)) return (0, 0);
    }

    function _isWhitespace(uint32 value) private pure returns (bool) {
        return value <= 0x20 || value == 0x85 || value == 0xA0 || value == 0x1680 ||
            (value >= 0x2000 && value <= 0x200A) || value == 0x2028 || value == 0x2029 ||
            value == 0x202F || value == 0x205F || value == 0x3000 || value == 0xFEFF;
    }

    function _validateExternalId(string calldata externalId) private pure returns (bytes32) {
        bytes calldata value = bytes(externalId);
        uint256 length = value.length;
        if (length < 3 || length > MAX_EXTERNAL_ID_LENGTH) revert InvalidExternalId(externalId);
        for (uint256 i; i < length; ++i) {
            bytes1 character = value[i];
            bool alphaNumeric = (character >= 0x41 && character <= 0x5A) || (character >= 0x30 && character <= 0x39);
            if (!alphaNumeric && (character != 0x2D || i == 0 || i + 1 == length)) revert InvalidExternalId(externalId);
        }
        if (length >= 10 && bytes10(value[:10]) == bytes10("CITY-LIVE-")) revert InvalidExternalId(externalId);
        return keccak256(value);
    }
}
