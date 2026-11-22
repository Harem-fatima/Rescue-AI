// =====================================================================
//  RESCUE AI — Native Bridge (RescueAI.Bridge.dll)
// ---------------------------------------------------------------------
//  This bridge is the ONLY new native code in the solution. It does NOT
//  modify, rewrite, delete or replace any existing backend file or
//  algorithm. The backend sources (Backend/RescueAI.cpp, Helpers.cpp,
//  EmergencyQueue.cpp) are compiled directly into this DLL and every
//  graph / heap / queue decision is still made by the original code.
//
//  Technique: the backend class exposes its members as `private` and all
//  of its user interaction flows through `cin <<` / `cout <<`. Instead of
//  editing the backend we (1) lift access control at COMPILE TIME ONLY
//  with `#define private public` around the backend includes (class
//  layout is unaffected) and (2) redirect `cin` / `cout` stream buffers
//  around backend calls so the interactive menu functions can be driven
//  programmatically and their console output captured.
//
//  Bridge-owned additions (new code, clearly documented, NOT backend
//  algorithm duplication):
//    * session activity log
//    * team "offline" flag (session only; marks team.available=false so
//      the backend never auto-assigns it)
//    * edit / remove of a team record (array surgery, refused while busy)
//    * edit / cancel of a *Pending* incident (queue refresh + heap rebuild
//      via the backend's own rebuildHeap()/removeById() helpers)
//
//  All bridge state (activity log, offline flags) is SESSION-ONLY.
//  Reports and teams themselves live inside the backend object exactly
//  as the original console application maintains them.
// =====================================================================

// Standard headers FIRST (before the access-specifier lift) so STL
// internals are never affected by the `private -> public` define.
#include <string>
#include <iostream>
#include <sstream>
#include <iomanip>
#include <vector>
#include <set>
#include <ctime>
#include <cstdlib>
#include <cstring>
#include <algorithm>
#include <cctype>

// ---- compile-time-only access lift around the untouched backend headers
#define private public
#include "RescueAI.h"
#undef private

using namespace std;

// ---------------------------------------------------------------------
//  DLL export macro
// ---------------------------------------------------------------------
#ifdef _WIN32
#define RA_API extern "C" __declspec(dllexport)
#else
#define RA_API extern "C" __attribute__((visibility("default")))
#endif

// ---------------------------------------------------------------------
//  Singleton backend instance (same behaviour as the console `app`)
// ---------------------------------------------------------------------
static RescueAI& backend() {
    static RescueAI instance;   // constructor builds graph + default teams
    return instance;
}

// ---------------------------------------------------------------------
//  Portability shim (localtime_s on MSVC, localtime_r elsewhere)
// ---------------------------------------------------------------------
static struct tm raLocalTime(time_t t) {
    struct tm tmv{};
#if defined(_MSC_VER)
    localtime_s(&tmv, &t);
#else
    localtime_r(&t, &tmv);
#endif
    return tmv;
}

// ---------------------------------------------------------------------
//  Session-only bridge state
// ---------------------------------------------------------------------
struct ActivityEntry { string time; string text; };
static vector<ActivityEntry>& activityLog() { static vector<ActivityEntry> v; return v; }
static set<int>& offlineTeamIds() { static set<int> s; return s; }
static string& sessionStart() { static string s = [] { char b[32]; time_t t = time(nullptr); struct tm tmv = raLocalTime(t); strftime(b, sizeof(b), "%Y-%m-%d %H:%M:%S", &tmv); return string(b); }(); return s; }

static string nowTime() { char b[16]; time_t t = time(nullptr); struct tm tmv = raLocalTime(t); strftime(b, sizeof(b), "%H:%M:%S", &tmv); return string(b); }
static void logActivity(const string& text) {
    auto& v = activityLog();
    v.push_back({ nowTime(), text });
    if (v.size() > 100) v.erase(v.begin());
}

// ---------------------------------------------------------------------
//  Tiny JSON helpers (hand-rolled; no external dependencies)
// ---------------------------------------------------------------------
static string jsonEscape(const string& in) {
    string out; out.reserve(in.size() + 16);
    for (char c : in) {
        switch (c) {
        case '"':  out += "\\\""; break;
        case '\\': out += "\\\\"; break;
        case '\b': out += "\\b";  break;
        case '\f': out += "\\f";  break;
        case '\n': out += "\\n";  break;
        case '\r': out += "\\r";  break;
        case '\t': out += "\\t";  break;
        default:
            if ((unsigned char)c < 0x20) { char buf[8]; snprintf(buf, sizeof(buf), "\\u%04x", c); out += buf; }
            else out += c;
        }
    }
    return out;
}
static string q(const string& s) { return "\"" + jsonEscape(s) + "\""; }
static string okWrap(bool success, const string& code) {
    string r = "{\"success\":"; r += success ? "true" : "false"; r += ","; r += code; r += "}"; return r;
}

// Shared result buffer (copied immediately by the C# caller).
static string& resultBuffer() { static string s; return s; }
static const char* ret(const string& s) { resultBuffer() = s; return resultBuffer().c_str(); }

// ---------------------------------------------------------------------
//  RAII stream redirectors (cin feed + cout capture) used to drive the
//  backend's interactive functions exactly as the console app would.
// ---------------------------------------------------------------------
struct FeedCin {
    stringstream ss;
    std::streambuf* old = nullptr;
    explicit FeedCin(const string& data) : ss(data) { old = cin.rdbuf(ss.rdbuf()); }
    ~FeedCin() { cin.rdbuf(old); }
};
struct CaptureCout {
    stringstream ss;
    std::streambuf* old = nullptr;
    CaptureCout() { old = cout.rdbuf(ss.rdbuf()); }
    ~CaptureCout() { cout.rdbuf(old); }
    string text() { return ss.str(); }
};

// ---------------------------------------------------------------------
//  Common JSON emitters
// ---------------------------------------------------------------------
static string reportToJson(RescueAI& app, int i) {
    const Emergency& e = app.reports[i];
    string r = "{";
    r += "\"id\":" + to_string(e.id);
    r += ",\"rid\":" + q(rid(e.id));
    r += ",\"type\":" + q(e.type);
    r += ",\"location\":" + to_string(e.location);
    r += ",\"locationName\":" + q(locationNames[e.location]);
    r += ",\"severity\":" + to_string(e.severity);
    r += ",\"severityLabel\":" + q(severityLabel(e.severity));
    r += ",\"status\":" + q(e.status);
    r += ",\"assignedTeam\":" + to_string(e.assignedTeam);
    if (e.assignedTeam != -1) r += ",\"assignedTeamName\":" + q("T" + to_string(e.assignedTeam));
    r += "}";
    return r;
}

static string teamStatus(RescueAI& app, int i) {
    const RescueTeam& t = app.teams[i];
    if (offlineTeamIds().count(t.id)) return "OFFLINE";
    return t.available ? "AVAILABLE" : "BUSY";
}
static string teamToJson(RescueAI& app, int i) {
    const RescueTeam& t = app.teams[i];
    string r = "{";
    r += "\"id\":" + to_string(t.id);
    r += ",\"name\":" + q(t.name);
    r += ",\"location\":" + to_string(t.location);
    r += ",\"locationName\":" + q(locationNames[t.location]);
    r += ",\"available\":"; r += t.available ? "true" : "false";
    r += ",\"status\":" + q(teamStatus(app, i));
    r += ",\"currentEmergency\":" + to_string(t.currentEmergency);
    r += ",\"currentEmergencyRid\":";
    r += t.currentEmergency != -1 ? q(rid(t.currentEmergency)) : "null";
    r += ",\"completedJobs\":" + to_string(t.completedJobs);
    r += "}";
    return r;
}

static string fullState() {
    RescueAI& app = backend();
    app.rebuildHeap();  // idempotent; keeps the heap in sync for the snapshot

    string r = "{";
    r += "\"generatedAt\":" + q(nowTime());
    r += ",\"sessionStart\":" + q(sessionStart());

    // locations
    r += ",\"locations\":[";
    for (int i = 0; i < NUM_LOCATIONS; i++) {
        if (i) r += ",";
        r += "{\"index\":" + to_string(i) + ",\"name\":" + q(locationNames[i]) + "}";
    }
    r += "]";

    // emergency types
    r += ",\"emergencyTypes\":[";
    for (int i = 0; i < NUM_TYPES; i++) { if (i) r += ","; r += q(emergencyTypes[i]); }
    r += "]";

    // roads (walk adjacency list, dedupe undirected edges)
    r += ",\"roads\":[";
    bool firstRoad = true;
    for (int i = 0; i < NUM_LOCATIONS; i++) {
        for (AdjNode* e = app.adjList[i]; e != nullptr; e = e->next) {
            if (e->city <= i) continue;   // emit each undirected edge once
            if (!firstRoad) r += ","; firstRoad = false;
            r += "{\"a\":" + to_string(i) + ",\"b\":" + to_string(e->city) + ",\"distance\":" + to_string(e->distance) + "}";
        }
    }
    r += "]";

    // reports (all, ever)
    r += ",\"reports\":[";
    for (int i = 0; i < app.reportCount; i++) { if (i) r += ","; r += reportToJson(app, i); }
    r += "]";

    // teams
    r += ",\"teams\":[";
    for (int i = 0; i < app.teamCount; i++) { if (i) r += ","; r += teamToJson(app, i); }
    r += "]";

    // pending queue (FIFO arrival order) — walk the backend's linked list
    r += ",\"pendingQueue\":[";
    bool firstQ = true;
    for (QNode* n = app.pendingQueue.front; n != nullptr; n = n->next) {
        if (!firstQ) r += ","; firstQ = false;
        r += to_string(n->reportId);
    }
    r += "]";

    // heap snapshot (root at index 0)
    r += ",\"heap\":[";
    for (int i = 0; i < app.heapSize; i++) {
        if (i) r += ",";
        int ri = app.heapArr[i];
        r += "{\"id\":" + to_string(app.reports[ri].id) + ",\"rid\":" + q(rid(app.reports[ri].id))
           + ",\"severity\":" + to_string(app.reports[ri].severity) + ",\"root\":" + (i == 0 ? string("true") : string("false")) + "}";
    }
    r += "]";

    // aggregate stats — only what the backend actually tracks
    int pending = 0, assigned = 0, completed = 0, cancelled = 0;
    long sevSum = 0; int sevCount = 0; int jobs = 0; int sevCritical = 0;
    for (int i = 0; i < app.reportCount; i++) {
        const Emergency& e = app.reports[i];
        if (e.status == "Pending") pending++;
        else if (e.status == "Assigned") assigned++;
        else if (e.status == "Completed") completed++;
        else if (e.status == "Cancelled") cancelled++;
        sevSum += e.severity; sevCount++;
        if (e.severity >= 4 && e.status == "Pending") sevCritical++;
    }
    int tAvail = 0, tBusy = 0, tOff = 0;
    for (int i = 0; i < app.teamCount; i++) {
        string s = teamStatus(app, i);
        if (s == "AVAILABLE") tAvail++; else if (s == "BUSY") tBusy++; else tOff++;
        jobs += app.teams[i].completedJobs;
    }
    r += ",\"stats\":{";
    r += "\"totalReports\":" + to_string(app.reportCount);
    r += ",\"pending\":" + to_string(pending);
    r += ",\"assigned\":" + to_string(assigned);
    r += ",\"completed\":" + to_string(completed);
    r += ",\"cancelled\":" + to_string(cancelled);
    r += ",\"criticalPending\":" + to_string(sevCritical);
    r += ",\"teamsTotal\":" + to_string(app.teamCount);
    r += ",\"teamsAvailable\":" + to_string(tAvail);
    r += ",\"teamsBusy\":" + to_string(tBusy);
    r += ",\"teamsOffline\":" + to_string(tOff);
    r += ",\"completedJobs\":" + to_string(jobs);
    r += ",\"avgSeverity\":" + (sevCount ? to_string((double)sevSum / sevCount) : string("0"));
    r += "}";

    // recent activity (session log)
    r += ",\"activity\":[";
    auto& v = activityLog();
    for (size_t i = 0; i < v.size(); i++) {
        if (i) r += ",";
        r += "{\"time\":" + q(v[i].time) + ",\"text\":" + q(v[i].text) + "}";
    }
    r += "]";

    r += "}";
    return r;
}

// Sanitize a team name for the backend's single-word cin >> name read.
static string sanitizeTeamName(const string& raw) {
    string out;
    for (char c : raw) {
        if (isalnum((unsigned char)c) && out.size() < 14) out += c;
        else if (c == ' ' || c == '-' || c == '_') { if (!out.empty() && out.size() < 14) out += '-'; }
        if (out.size() >= 14) break;
    }
    while (!out.empty() && out.back() == '-') out.pop_back();
    return out;
}

static int findReportIdx(RescueAI& app, int id) {
    for (int i = 0; i < app.reportCount; i++) if (app.reports[i].id == id) return i;
    return -1;
}
static int findTeamIdxById(RescueAI& app, int id) {
    for (int i = 0; i < app.teamCount; i++) if (app.teams[i].id == id) return i;
    return -1;
}
// Busy = on an assignment. An OFFLINE team is unavailable by choice, not busy.
static bool teamIsBusy(RescueAI& app, int i) {
    return app.teams[i].currentEmergency != -1
        || (!app.teams[i].available && !offlineTeamIds().count(app.teams[i].id));
}

// =====================================================================
//  Exported API
// =====================================================================
RA_API const char* Ra_GetVersion() {
    return ret("{\"app\":\"RESCUE AI\",\"bridge\":\"1.0.0\",\"backend\":\"original Rescue-ai console backend (unchanged)\",\"locations\":" + to_string(NUM_LOCATIONS) + ",\"types\":" + to_string(NUM_TYPES) + "}");
}

RA_API const char* Ra_GetState() {
    return ret(okWrap(true, "\"state\":" + fullState()));
}

RA_API const char* Ra_AddEmergency(int typeIndex1Based, int locationIndex1Based, int severity) {
    RescueAI& app = backend();
    if (typeIndex1Based < 1 || typeIndex1Based > NUM_TYPES)
        return ret(okWrap(false, "\"message\":\"Type must be 1-" + to_string(NUM_TYPES) + "\""));
    if (locationIndex1Based < 1 || locationIndex1Based > NUM_LOCATIONS)
        return ret(okWrap(false, "\"message\":\"Location must be 1-" + to_string(NUM_LOCATIONS) + "\""));
    if (severity < 1 || severity > 5)
        return ret(okWrap(false, "\"message\":\"Severity must be 1-5\""));
    if (app.reportCount >= MAX_REPORTS)
        return ret(okWrap(false, "\"message\":\"Report storage is full (100)\""));

    int beforeCount = app.reportCount;
    string feed = to_string(typeIndex1Based) + "\n" + to_string(locationIndex1Based) + "\n" + to_string(severity) + "\n";
    {
        CaptureCout cap;
        FeedCin in(feed);
        app.addEmergency();          // original backend code path
    }
    if (app.reportCount == beforeCount)
        return ret(okWrap(false, "\"message\":\"Backend refused the report (storage full)\""));

    const Emergency& e = app.reports[app.reportCount - 1];
    logActivity("Emergency " + rid(e.id) + " registered: " + e.type + " at " + locationNames[e.location]
        + " (severity " + to_string(e.severity) + " " + severityLabel(e.severity) + ")");

    string body = "\"message\":\"Emergency " + rid(e.id) + " registered\",\"report\":" + reportToJson(app, app.reportCount - 1);
    return ret(okWrap(true, body));
}

RA_API const char* Ra_EditIncident(int reportId, int typeIndex1Based, int locationIndex1Based, int severity) {
    RescueAI& app = backend();
    int ri = findReportIdx(app, reportId);
    if (ri == -1) return ret(okWrap(false, "\"message\":\"No report with ID " + to_string(reportId) + "\""));
    if (app.reports[ri].status != "Pending")
        return ret(okWrap(false, "\"message\":\"Only Pending incidents can be edited; this one is " + jsonEscape(app.reports[ri].status) + "\""));
    if (typeIndex1Based < 1 || typeIndex1Based > NUM_TYPES || locationIndex1Based < 1 || locationIndex1Based > NUM_LOCATIONS || severity < 1 || severity > 5)
        return ret(okWrap(false, "\"message\":\"Invalid type/location/severity\""));

    app.reports[ri].type = emergencyTypes[typeIndex1Based - 1];
    app.reports[ri].location = locationIndex1Based - 1;
    app.reports[ri].severity = severity;
    // Refresh the FIFO queue entry (it stores copies of type/location/severity);
    // NOTE: the incident moves to the rear of the pending queue.
    app.pendingQueue.removeById(reportId);
    app.pendingQueue.enqueue(reportId, app.reports[ri].type, locationNames[app.reports[ri].location], severity);
    app.rebuildHeap();

    logActivity("Incident " + rid(reportId) + " edited (type/location/severity updated)");
    return ret(okWrap(true, "\"message\":\"Incident " + rid(reportId) + " updated\",\"report\":" + reportToJson(app, ri)));
}

RA_API const char* Ra_CancelIncident(int reportId) {
    RescueAI& app = backend();
    int ri = findReportIdx(app, reportId);
    if (ri == -1) return ret(okWrap(false, "\"message\":\"No report with ID " + to_string(reportId) + "\""));
    if (app.reports[ri].status != "Pending")
        return ret(okWrap(false, "\"message\":\"Only Pending incidents can be cancelled; this one is " + jsonEscape(app.reports[ri].status) + ". Complete it instead.\""));

    app.pendingQueue.removeById(reportId);
    app.reports[ri].status = "Cancelled";
    app.rebuildHeap();

    logActivity("Incident " + rid(reportId) + " cancelled by operator");
    return ret(okWrap(true, "\"message\":\"Incident " + rid(reportId) + " cancelled\""));
}

RA_API const char* Ra_AssignTeam(int reportId) {
    RescueAI& app = backend();
    int ri = findReportIdx(app, reportId);
    if (ri == -1) return ret(okWrap(false, "\"message\":\"No report with ID " + to_string(reportId) + "\""));
    string captured;
    {
        CaptureCout cap;
        app.assignTeamToReport(reportId);   // original backend assignment (Dijkstra comparison)
        captured = cap.text();
    }
    ri = findReportIdx(app, reportId);
    bool assigned = (app.reports[ri].status == "Assigned");
    int teamId = app.reports[ri].assignedTeam;
    if (assigned) {
        string tname = "T" + to_string(teamId);
        int ti = findTeamIdxById(app, teamId);
        if (ti != -1) tname += " (" + app.teams[ti].name + ")";
        logActivity("Incident " + rid(reportId) + " ASSIGNED to Team " + tname);
    } else {
        logActivity("Assignment attempt for " + rid(reportId) + " failed");
    }
    string body = string("\"message\":") + q(assigned ? "Team assigned" : "Assignment failed — see backend log")
        + ",\"assigned\":" + (assigned ? "true" : "false")
        + ",\"assignedTeam\":" + to_string(teamId)
        + ",\"backendLog\":" + q(captured);
    return ret(okWrap(assigned, body));
}

RA_API const char* Ra_ProcessHighestPriority() {
    RescueAI& app = backend();
    app.rebuildHeap();
    int targetId = -1;
    if (app.heapSize > 0) targetId = app.reports[app.heapArr[0]].id;

    string captured;
    {
        CaptureCout cap;
        app.processHighestPriority();       // original backend code path
        captured = cap.text();
    }
    bool assigned = false;
    int ri = targetId == -1 ? -1 : findReportIdx(app, targetId);
    if (ri != -1) assigned = (app.reports[ri].status == "Assigned");
    if (targetId == -1) {
        return ret(okWrap(false, "\"message\":\"No pending emergencies to process\",\"backendLog\":" + q(captured)));
    }
    logActivity(assigned ? ("Highest-priority incident " + rid(targetId) + " processed and assigned")
                         : ("Highest-priority incident " + rid(targetId) + " could not be assigned (stayed pending)"));
    string body = string("\"message\":") + q(assigned ? "Highest-priority incident dispatched" : "Could not assign — teams exhausted/unreachable")
        + ",\"reportId\":" + to_string(targetId)
        + ",\"assigned\":" + (assigned ? "true" : "false")
        + ",\"backendLog\":" + q(captured);
    return ret(okWrap(assigned, body));
}

RA_API const char* Ra_CompleteEmergency(int reportId) {
    RescueAI& app = backend();
    int ri = findReportIdx(app, reportId);
    if (ri == -1) return ret(okWrap(false, "\"message\":\"No report with ID " + to_string(reportId) + "\""));
    string captured;
    {
        CaptureCout cap;
        FeedCin in(to_string(reportId) + "\n");
        app.completeEmergency();            // original backend code path
        captured = cap.text();
    }
    ri = findReportIdx(app, reportId);
    bool completed = (app.reports[ri].status == "Completed");
    if (completed) logActivity("Incident " + rid(reportId) + " marked COMPLETED");
    else logActivity("Completion attempt for " + rid(reportId) + " failed");
    string body = string("\"message\":") + q(completed ? "Incident completed" : "Incident is not in Assigned state")
        + ",\"completed\":" + (completed ? "true" : "false")
        + ",\"backendLog\":" + q(captured);
    return ret(okWrap(completed, body));
}

RA_API const char* Ra_ShortestPath(int srcIndex0Based, int destIndex0Based) {
    RescueAI& app = backend();
    if (srcIndex0Based < 0 || srcIndex0Based >= NUM_LOCATIONS || destIndex0Based < 0 || destIndex0Based >= NUM_LOCATIONS)
        return ret(okWrap(false, "\"message\":\"Invalid location index\""));

    int parent[NUM_LOCATIONS];
    int dist = app.dijkstra(srcIndex0Based, destIndex0Based, parent);  // original backend algorithm
    if (dist == -1)
        return ret(okWrap(false, "\"message\":\"No route exists between the two locations\""));

    // Walk parent links (same reconstruction the backend's printRoute performs)
    int path[NUM_LOCATIONS]; int n = 0;
    for (int v = destIndex0Based; v != -1; v = parent[v]) path[n++] = v;
    string body = "\"distance\":" + to_string(dist) + ",\"pathIndexes\":[";
    string names;
    for (int i = n - 1; i >= 0; i--) {
        if (i != n - 1) body += ",";
        body += to_string(path[i]);
        names += (i != n - 1 ? " -> " : "") + string(locationNames[path[i]]);
    }
    body += "],\"pathNames\":" + q(names);
    return ret(okWrap(true, body));
}

RA_API const char* Ra_Traversal(int which, int startIndex0Based) {  // which: 0 = BFS, 1 = DFS
    RescueAI& app = backend();
    if (startIndex0Based < 0 || startIndex0Based >= NUM_LOCATIONS)
        return ret(okWrap(false, "\"message\":\"Invalid start index\""));

    string captured;
    {
        CaptureCout cap;
        if (which == 0) app.bfsTraversal(startIndex0Based);   // original backend traversal
        else app.dfsTraversal(startIndex0Based);              // original backend traversal
        captured = cap.text();
    }
    // Extract the "A -> B -> C" line from the captured console output.
    string order;
    {
        size_t pos = captured.find("\n  ");
        while (pos != string::npos) {
            size_t end = captured.find('\n', pos + 1);
            string line = captured.substr(pos + 3, end == string::npos ? string::npos : end - (pos + 3));
            if (line.find('>') != string::npos || line.find(locationNames[startIndex0Based]) != string::npos) { order = line; break; }
            pos = captured.find("\n  ", end == string::npos ? captured.size() : end);
        }
    }
    string body = string("\"traversal\":") + q(which == 0 ? "BFS" : "DFS")
        + ",\"start\":" + q(string(locationNames[startIndex0Based]))
        + ",\"order\":" + q(order)
        + ",\"raw\":" + q(captured);
    return ret(okWrap(true, body));
}

RA_API const char* Ra_AddTeam(const char* teamName, int locationIndex1Based) {
    RescueAI& app = backend();
    string name = sanitizeTeamName(teamName ? teamName : "");
    if (name.empty()) return ret(okWrap(false, "\"message\":\"Team name must contain at least one letter or digit\""));
    if (locationIndex1Based < 1 || locationIndex1Based > NUM_LOCATIONS)
        return ret(okWrap(false, "\"message\":\"Base location must be 1-" + to_string(NUM_LOCATIONS) + "\""));
    if (app.teamCount >= MAX_TEAMS)
        return ret(okWrap(false, "\"message\":\"Team storage is full (20)\""));

    int before = app.teamCount;
    {
        CaptureCout cap;
        FeedCin in(name + "\n" + to_string(locationIndex1Based) + "\n");
        app.addTeam();                       // original backend code path
    }
    if (app.teamCount == before)
        return ret(okWrap(false, "\"message\":\"Backend refused the new team (storage full)\""));

    RescueTeam& t = app.teams[app.teamCount - 1];
    logActivity("Rescue Team T" + to_string(t.id) + " (" + t.name + ") added at " + locationNames[t.location]);
    string body = "\"message\":\"Team T" + to_string(t.id) + " (" + t.name + ") added\",\"team\":" + teamToJson(app, app.teamCount - 1);
    return ret(okWrap(true, body));
}

RA_API const char* Ra_UpdateTeam(int teamId, const char* newName, int newLocationIndex1Based) {
    RescueAI& app = backend();
    int ti = findTeamIdxById(app, teamId);
    if (ti == -1) return ret(okWrap(false, "\"message\":\"No team with ID " + to_string(teamId) + "\""));
    if (teamIsBusy(app, ti))
        return ret(okWrap(false, "\"message\":\"Team is busy on an assignment; release it first (Complete Emergency)\""));

    if (newName && *newName) {
        string clean = sanitizeTeamName(newName);
        if (!clean.empty()) app.teams[ti].name = clean;
    }
    if (newLocationIndex1Based >= 1 && newLocationIndex1Based <= NUM_LOCATIONS)
        app.teams[ti].location = newLocationIndex1Based - 1;

    logActivity("Team T" + to_string(teamId) + " (" + app.teams[ti].name + ") updated");
    return ret(okWrap(true, "\"message\":\"Team updated\",\"team\":" + teamToJson(app, ti)));
}

RA_API const char* Ra_RemoveTeam(int teamId) {
    RescueAI& app = backend();
    int ti = findTeamIdxById(app, teamId);
    if (ti == -1) return ret(okWrap(false, "\"message\":\"No team with ID " + to_string(teamId) + "\""));
    if (teamIsBusy(app, ti))
        return ret(okWrap(false, "\"message\":\"Team is busy on an assignment; release it first (Complete Emergency)\""));

    string tName = app.teams[ti].name;
    for (int i = ti; i < app.teamCount - 1; i++) app.teams[i] = app.teams[i + 1];
    app.teamCount--;
    offlineTeamIds().erase(teamId);

    logActivity("Team T" + to_string(teamId) + " (" + tName + ") removed from roster");
    return ret(okWrap(true, "\"message\":\"Team T" + to_string(teamId) + " (" + tName + ") removed\""));
}

RA_API const char* Ra_SetTeamOffline(int teamId, int offline) {
    RescueAI& app = backend();
    int ti = findTeamIdxById(app, teamId);
    if (ti == -1) return ret(okWrap(false, "\"message\":\"No team with ID " + to_string(teamId) + "\""));

    if (offline) {
        if (teamIsBusy(app, ti))
            return ret(okWrap(false, "\"message\":\"Team is busy; complete its assignment before setting it OFFLINE\""));
        offlineTeamIds().insert(teamId);
        app.teams[ti].available = false;    // backend will never auto-assign an unavailable team
        logActivity("Team T" + to_string(teamId) + " (" + app.teams[ti].name + ") set OFFLINE");
    } else {
        offlineTeamIds().erase(teamId);
        app.teams[ti].available = true;     // back in rotation
        logActivity("Team T" + to_string(teamId) + " (" + app.teams[ti].name + ") set AVAILABLE");
    }
    return ret(okWrap(true, "\"message\":\"Team updated\",\"team\":" + teamToJson(app, ti)));
}
