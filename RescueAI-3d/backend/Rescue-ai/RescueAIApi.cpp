// RescueAIApi.cpp
// JSON layer for the web command centre. Every function here calls the ORIGINAL
// RescueAI logic (queue, max-heap, Dijkstra, BFS, DFS, team assignment) and only
// formats the result as JSON. No algorithm is re-implemented here.
#include "RescueAI.h"
#include <sstream>
#include <iostream>
#include <ctime>

// ---------- tiny JSON helpers ----------
static string q(const string& s)
{
    string o = "\"";
    for (size_t i = 0; i < s.size(); i++) {
        unsigned char c = (unsigned char)s[i];
        if (c == '"') o += "\\\"";
        else if (c == '\\') o += "\\\\";
        else if (c == '\n') o += "\\n";
        else if (c == '\r') o += "\\r";
        else if (c == '\t') o += "\\t";
        else if (c < 0x20) o += " ";
        else o += (char)c;
    }
    return o + "\"";
}
static string n(long long v) { return to_string(v); }
static string b(bool v) { return v ? "true" : "false"; }
static string errJson(const string& msg) { return "{\"ok\":false,\"error\":" + q(msg) + "}"; }

// Captures everything the original code prints with cout, so the UI can show the real algorithm trace.
class CoutCapture
{
    ostringstream buf;
    streambuf* old;
public:
    CoutCapture() { old = cout.rdbuf(buf.rdbuf()); }
    ~CoutCapture() { cout.rdbuf(old); }
    string traceJson()
    {
        string all = buf.str();
        string out = "[";
        size_t start = 0; bool first = true;
        while (start < all.size()) {
            size_t e = all.find('\n', start);
            if (e == string::npos) e = all.size();
            string line = all.substr(start, e - start);
            if (!line.empty()) { if (!first) out += ","; out += q(line); first = false; }
            start = e + 1;
        }
        return out + "]";
    }
};

static int typeIndexOf(const string& t)
{
    for (int i = 0; i < NUM_TYPES; i++) if (emergencyTypes[i] == t) return i;
    return NUM_TYPES - 1;
}

// Pops a COPY of the heap array until empty -> pending report IDs, highest priority first.
int RescueAI::priorityOrder(int ids[])
{
    rebuildHeap();
    int savedArr[MAX_REPORTS];
    int savedSize = heapSize;
    for (int i = 0; i < heapSize; i++) savedArr[i] = heapArr[i];
    int cnt = 0;
    while (heapSize > 0) ids[cnt++] = reports[heapPop()].id;
    for (int i = 0; i < savedSize; i++) heapArr[i] = savedArr[i];
    heapSize = savedSize;
    return cnt;
}

// ---------- state ----------
string RescueAI::apiState()
{
    int order[MAX_REPORTS];
    int orderN = priorityOrder(order);
    string j = "{\"ok\":true,\"serverTime\":" + n((long long)time(nullptr));

    j += ",\"types\":[";
    for (int i = 0; i < NUM_TYPES; i++) j += (i ? "," : "") + q(emergencyTypes[i]);
    j += "],\"severities\":[\"Low\",\"Moderate\",\"High\",\"Critical\",\"Catastrophic\"]";

    // City graph (adjacency list): nodes + each undirected road once.
    j += ",\"network\":{\"nodes\":[";
    for (int i = 0; i < NUM_LOCATIONS; i++) j += (i ? "," : "") + string("{\"id\":") + n(i) + ",\"name\":" + q(locationNames[i]) + "}";
    j += "],\"edges\":[";
    bool first = true;
    for (int i = 0; i < NUM_LOCATIONS; i++)
        for (AdjNode* e = adjList[i]; e != nullptr; e = e->next)
            if (i < e->city) {
                j += string(first ? "" : ",") + "{\"a\":" + n(i) + ",\"b\":" + n(e->city) + ",\"km\":" + n(e->distance) + "}";
                first = false;
            }
    j += "]}";

    // Reports
    int done = 0, active = 0, pending = 0;
    j += ",\"reports\":[";
    for (int i = 0; i < reportCount; i++) {
        const Emergency& e = reports[i];
        int rank = -1;
        for (int k = 0; k < orderN; k++) if (order[k] == e.id) rank = k;
        if (e.status == "Completed") done++; else if (e.status == "Assigned") active++; else pending++;
        j += string(i ? "," : "") + "{\"id\":" + n(e.id) + ",\"label\":" + q(rid(e.id)) +
            ",\"type\":" + q(e.type) + ",\"typeIndex\":" + n(typeIndexOf(e.type)) +
            ",\"location\":" + n(e.location) + ",\"locationName\":" + q(locationNames[e.location]) +
            ",\"severity\":" + n(e.severity) + ",\"severityLabel\":" + q(severityLabel(e.severity)) +
            ",\"status\":" + q(e.status) + ",\"assignedTeam\":" + n(e.assignedTeam) +
            ",\"description\":" + q(e.description) + ",\"priorityRank\":" + n(rank) +
            ",\"reportedAt\":" + n(e.reportedAt) + ",\"assignedAt\":" + n(e.assignedAt) +
            ",\"completedAt\":" + n(e.completedAt) + "}";
    }
    j += "]";

    // Teams
    int avail = 0;
    j += ",\"teams\":[";
    for (int i = 0; i < teamCount; i++) {
        const RescueTeam& t = teams[i];
        if (t.available) avail++;
        j += string(i ? "," : "") + "{\"id\":" + n(t.id) + ",\"name\":" + q(t.name) +
            ",\"location\":" + n(t.location) + ",\"locationName\":" + q(locationNames[t.location]) +
            ",\"available\":" + b(t.available) + ",\"currentEmergency\":" + n(t.currentEmergency) +
            ",\"completedJobs\":" + n(t.completedJobs) + "}";
    }
    j += "]";

    // Linked-list queue (FIFO order) and max-heap (array order, root first)
    j += ",\"queue\":[";
    first = true;
    for (const QNode* p = pendingQueue.getFront(); p != nullptr; p = p->next) {
        j += string(first ? "" : ",") + n(p->reportId); first = false;
    }
    j += "],\"heap\":[";
    for (int i = 0; i < heapSize; i++) j += string(i ? "," : "") + n(reports[heapArr[i]].id);
    j += "],\"priorityOrder\":[";
    for (int i = 0; i < orderN; i++) j += string(i ? "," : "") + n(order[i]);
    j += "]";

    // Activity log (last 150, oldest first)
    int total = eventCount < MAX_EVENTS ? eventCount : MAX_EVENTS;
    int take = total < 150 ? total : 150;
    j += ",\"events\":[";
    for (int k = 0; k < take; k++) {
        int idx = (eventCount - take + k) % MAX_EVENTS;
        const EventRec& ev = eventLog[idx];
        j += string(k ? "," : "") + "{\"t\":" + n(ev.t) + ",\"kind\":" + q(ev.kind) + ",\"reportId\":" + n(ev.reportId) +
            ",\"teamId\":" + n(ev.teamId) + ",\"text\":" + q(ev.text) + "}";
    }
    j += "]";

    j += ",\"stats\":{\"total\":" + n(reportCount) + ",\"pending\":" + n(pending) + ",\"active\":" + n(active) +
        ",\"completed\":" + n(done) + ",\"teams\":" + n(teamCount) + ",\"teamsAvailable\":" + n(avail) +
        ",\"teamsBusy\":" + n(teamCount - avail) + ",\"maxReports\":" + n(MAX_REPORTS) + ",\"maxTeams\":" + n(MAX_TEAMS) + "}}";
    return j;
}

// ---------- actions ----------
string RescueAI::apiAddEmergency(int typeIndex, int location, int severity, const string& description)
{
    if (typeIndex < 0 || typeIndex >= NUM_TYPES) return errJson("Invalid emergency type.");
    if (location < 0 || location >= NUM_LOCATIONS) return errJson("Invalid location.");
    if (severity < 1 || severity > 5) return errJson("Severity must be 1 to 5.");
    if (reportCount >= MAX_REPORTS) return errJson("Report storage is full (" + to_string(MAX_REPORTS) + "). Reset the simulation to continue.");
    string d = description.substr(0, 160);
    int ri;
    {
        CoutCapture cap;
        ri = createEmergency(typeIndex, location, severity, d);
    }
    int order[MAX_REPORTS];
    int cnt = priorityOrder(order), rank = -1;
    for (int k = 0; k < cnt; k++) if (order[k] == reports[ri].id) rank = k;
    logEvent("priority", reports[ri].id, -1, rid(reports[ri].id) + " ranked #" + to_string(rank + 1) + " of " + to_string(cnt) +
        " pending in the priority heap (severity " + to_string(reports[ri].severity) + ")");
    return "{\"ok\":true,\"id\":" + n(reports[ri].id) + ",\"priorityRank\":" + n(rank) + "}";
}

string RescueAI::apiDispatch(int reportId)
{
    AssignResult r;
    string trace;
    bool ok;
    { CoutCapture cap; ok = assignTeamToReport(reportId, &r); trace = cap.traceJson(); }
    string j = "{\"ok\":" + b(ok) + ",\"message\":" + q(r.message) + ",\"trace\":" + trace;
    if (ok) {
        j += ",\"assignment\":{\"reportId\":" + n(r.reportId) + ",\"teamId\":" + n(r.teamId) + ",\"teamName\":" + q(r.teamName) +
            ",\"from\":" + n(r.fromLoc) + ",\"to\":" + n(r.toLoc) + ",\"distanceKm\":" + n(r.distance) + ",\"path\":[";
        for (int i = 0; i < r.pathLen; i++) j += (i ? "," : "") + n(r.path[i]);
        j += "],\"candidates\":[";
        for (int i = 0; i < r.candCount; i++) {
            int ti = findTeamById(r.candTeamId[i]);
            j += string(i ? "," : "") + "{\"teamId\":" + n(r.candTeamId[i]) + ",\"teamName\":" + q(ti >= 0 ? teams[ti].name : "") +
                ",\"distanceKm\":" + n(r.candDist[i]) + "}";
        }
        j += "]}";
    }
    return j + "}";
}

string RescueAI::apiDispatchNext()
{
    AssignResult r;
    string trace;
    bool ok;
    { CoutCapture cap; ok = processNext(&r); trace = cap.traceJson(); }
    string j = "{\"ok\":" + b(ok) + ",\"message\":" + q(r.message) + ",\"trace\":" + trace;
    if (ok) {
        j += ",\"assignment\":{\"reportId\":" + n(r.reportId) + ",\"teamId\":" + n(r.teamId) + ",\"teamName\":" + q(r.teamName) +
            ",\"from\":" + n(r.fromLoc) + ",\"to\":" + n(r.toLoc) + ",\"distanceKm\":" + n(r.distance) + ",\"path\":[";
        for (int i = 0; i < r.pathLen; i++) j += (i ? "," : "") + n(r.path[i]);
        j += "],\"candidates\":[";
        for (int i = 0; i < r.candCount; i++) {
            int ti = findTeamById(r.candTeamId[i]);
            j += string(i ? "," : "") + "{\"teamId\":" + n(r.candTeamId[i]) + ",\"teamName\":" + q(ti >= 0 ? teams[ti].name : "") +
                ",\"distanceKm\":" + n(r.candDist[i]) + "}";
        }
        j += "]}";
    }
    return j + "}";
}

string RescueAI::apiComplete(int reportId)
{
    bool ok;
    string trace;
    { CoutCapture cap; ok = completeReport(reportId); trace = cap.traceJson(); }
    return "{\"ok\":" + b(ok) + ",\"message\":" + q(ok ? "Completed." : "Report is not in Assigned state.") + ",\"trace\":" + trace + "}";
}

string RescueAI::apiAddTeam(const string& name, int location)
{
    if (location < 0 || location >= NUM_LOCATIONS) return errJson("Invalid base location.");
    if (teamCount >= MAX_TEAMS) return errJson("Team storage is full (" + to_string(MAX_TEAMS) + ").");
    string clean;
    for (size_t i = 0; i < name.size() && clean.size() < 16; i++) {
        char c = name[i];
        if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) clean += c;
    }
    if (clean.empty()) return errJson("Team name must contain letters or digits (one word).");
    int ti;
    { CoutCapture cap; ti = createTeam(clean, location); }
    return "{\"ok\":true,\"id\":" + n(teams[ti].id) + "}";
}

string RescueAI::apiRoute(int from, int to)
{
    if (from < 0 || from >= NUM_LOCATIONS || to < 0 || to >= NUM_LOCATIONS) return errJson("Invalid location.");
    int parent[NUM_LOCATIONS];
    int dist = dijkstra(from, to, parent);
    if (dist == -1) return "{\"ok\":true,\"reachable\":false,\"algorithm\":\"dijkstra\"}";
    int path[NUM_LOCATIONS];
    int len = buildPath(parent, to, path);
    string j = "{\"ok\":true,\"reachable\":true,\"algorithm\":\"dijkstra\",\"distanceKm\":" + n(dist) + ",\"path\":[";
    for (int i = 0; i < len; i++) j += (i ? "," : "") + n(path[i]);
    return j + "]}";
}

string RescueAI::apiTraverse(bool dfs, int start)
{
    if (start < 0 || start >= NUM_LOCATIONS) return errJson("Invalid start location.");
    bool visited[NUM_LOCATIONS];
    int order[NUM_LOCATIONS];
    int cnt = 0;
    if (dfs) {
        for (int i = 0; i < NUM_LOCATIONS; i++) visited[i] = false;
        dfsHelper(start, visited, order, cnt);
    } else {
        cnt = bfsCompute(start, order, visited);
    }
    string j = string("{\"ok\":true,\"algorithm\":") + q(dfs ? "dfs" : "bfs") + ",\"order\":[";
    for (int i = 0; i < cnt; i++) j += (i ? "," : "") + n(order[i]);
    j += "],\"unreachable\":[";
    bool first = true;
    for (int i = 0; i < NUM_LOCATIONS; i++) if (!visited[i]) { j += string(first ? "" : ",") + n(i); first = false; }
    return j + "]}";
}

string RescueAI::apiLogEvent(const string& kind, int reportId, int teamId, const string& text)
{
    if (kind != "enroute" && kind != "arrived" && kind != "note") return errJson("Unsupported event kind.");
    logEvent(kind, reportId, teamId, text.substr(0, 200));
    return "{\"ok\":true}";
}

string RescueAI::apiReset()
{
    clearAll();
    logEvent("reset", -1, -1, "Simulation reset: queue, heap and reports cleared, default teams restored");
    return "{\"ok\":true}";
}
