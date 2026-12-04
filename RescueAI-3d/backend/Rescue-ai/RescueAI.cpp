#include "RescueAI.h"
#include <iostream>
#include <iomanip>
#include <ctime>
// Constructor: initialize counters and pointers, then create the city and default teams.
RescueAI::RescueAI()
{
    reportCount = 0;
    nextReportId = 1001;
    teamCount = 0;
    nextTeamId = 1;
    heapSize = 0;
    eventCount = 0;
    // Start every adjacency-list head as empty.
    for (int i = 0; i < NUM_LOCATIONS; i++) adjList[i] = nullptr;
    buildCityNetwork();
    addDefaultTeams();
}
// Destructor: release every dynamically created graph node to avoid memory leaks.
RescueAI::~RescueAI() {                       // free every adjacency list
    for (int i = 0; i < NUM_LOCATIONS; i++)
    {
        AdjNode* cur = adjList[i];
        while (cur != nullptr) {
            AdjNode* nxt = cur->next;
            delete cur;
            cur = nxt;
        }
        adjList[i] = nullptr;
    }
}
// Prints the options available in the main program menu.
void RescueAI::showMenu() {
    cout << "\n================ MAIN MENU ================\n";
    cout << " 1. Add Emergency Report\n";
    cout << " 2. View All Reports\n";
    cout << " 3. View Pending Emergencies\n";
    cout << " 4. Process Highest Priority Emergency\n";
    cout << " 5. View Priority Heap\n";
    cout << " 6. View Rescue Teams\n";
    cout << " 7. Assign Rescue Team\n";
    cout << " 8. Complete Emergency\n";
    cout << " 9. Display City Network\n";
    cout << "10. Find Shortest Route\n";
    cout << "11. Explore City Using BFS\n";
    cout << "12. Explore City Using DFS\n";
    cout << "13. Exit\n";
}
// Reads emergency details, stores the report, and adds it to both pending structures.
void RescueAI::addEmergency() {
    cout << "\n--- Add Emergency Report ---\n";
    if (reportCount >= MAX_REPORTS) {
        cout << "  Report storage is full! Cannot add more reports.\n";
        return;
    }
    cout << "  Emergency type:\n";
    for (int i = 0; i < NUM_TYPES; i++)
        cout << "   " << (i + 1) << ". " << emergencyTypes[i] << "\n";
    int t = readInt("  Choose type (1-7): ", 1, NUM_TYPES);
    cout << "  Emergency location:\n";
    printLocationMenu();
    int loc = readInt("  Choose location (1-8): ", 1, NUM_LOCATIONS) - 1;
    int sev = readInt("  Severity (1=Low .. 5=Catastrophic): ", 1, 5);
    // Build the record, then put it into the queue and the heap (see createEmergency).
    int ri = createEmergency(t - 1, loc, sev, "");
    Emergency& e = reports[ri];
    cout << "  " << rid(e.id) << " added [Pending]: " << e.type<< " at " << locationNames[loc]
        << " (severity " << e.severity << " " << severityLabel(e.severity) << ")\n";
    cout << "  -> Entered pending queue and priority heap.\n";
}
// Displays every emergency report, including its current status and assigned team.
void RescueAI::viewAllReports() {
    cout << "\n--- All Emergency Reports ---\n";
    if (reportCount == 0) {
        cout << "  No reports yet. Add one with menu option 1.\n";
        return;
    }
    cout << left
        << setw(10) << "ID" << setw(18) << "Type"
        << setw(22) << "Location" << setw(16) << "Severity"
        << setw(12) << "Status" << "Team\n";
    for (int i = 0; i < reportCount; i++) {
        cout << left
            << setw(10) << rid(reports[i].id)
            << setw(18) << reports[i].type
            << setw(22) << locationNames[reports[i].location]
            << setw(16) << (to_string(reports[i].severity) + "-" + severityLabel(reports[i].severity))
            << setw(12) << reports[i].status;
        if (reports[i].assignedTeam == -1) cout << "-\n";
        else cout << "T" << reports[i].assignedTeam << "\n";
    }
    cout << "  Total reports: " << reportCount << "\n";
}
// Displays pending reports in the order in which they entered the linked-list queue.
void RescueAI::viewPending() {
    cout << "\n--- Pending Emergencies (Queue, FIFO arrival order) ---\n";
    pendingQueue.display();
}
// Removes the highest-severity pending report from the heap and tries to assign a team.
void RescueAI::processHighestPriority() {
    cout << "\n--- Process Highest Priority Emergency ---\n";
    processNext(nullptr);
}
// Shared body of "process highest priority": pop the heap root and try to assign a team.
bool RescueAI::processNext(AssignResult* out) {
    rebuildHeap();                              // keep heap in sync
    if (heapSize == 0) 
    {
        cout << "  No pending emergencies to process.\n";
        if (out) { out->ok = false; out->message = "No pending emergencies to process."; }
        return false;
    }
    int ri = heapPop();                  // most severe report
    cout << "  Highest priority: " << rid(reports[ri].id) << " | "
        << reports[ri].type << " at " << locationNames[reports[ri].location]
        << " | severity " << reports[ri].severity
        << " (" << severityLabel(reports[ri].severity) << ")\n";

    bool ok = assignTeamToReport(reports[ri].id, out);
    if (!ok) {
        heapPush(ri);                           // stays pending for later
        cout << "  Report remains pending at the top of the heap.\n";
    }
    return ok;
}

// Displays the current max-heap; its root has the highest emergency priority.
void RescueAI::viewHeap() {
    cout << "\n--- Priority Heap (max-heap, root = highest severity) ---\n";
    rebuildHeap();
    if (heapSize == 0) 
    {
        cout << "  Heap is empty. No pending emergencies.\n";
        return;
    }
    for (int i = 0; i < heapSize; i++) {
        int ri = heapArr[i];
        cout << "  [" << i << "] " << rid(reports[ri].id)
            << " | " << reports[ri].type
            << " | " << locationNames[reports[ri].location]
            << " | severity " << reports[ri].severity
            << " (" << severityLabel(reports[ri].severity) << ")";
        if (i == 0) cout << "   <-- ROOT (processed next)";
        cout << "\n";
    }
    cout << "  Reports in heap: " << heapSize << "\n";
}
// Shows rescue-team details and lets the user add another team.
void RescueAI::viewTeamsMenu() {
    int choice;
    do {
        cout << "\n--- Rescue Teams ---\n";
        if (teamCount == 0) {
            cout << "  No teams yet.\n";
        }
        else {
            cout << left
                << setw(6) << "ID" << setw(12) << "Name"
                << setw(22) << "Current Location" << setw(20) << "Status"
                << "Jobs Done\n";
            for (int i = 0; i < teamCount; i++) {
                cout << left
                    << setw(6) << teams[i].id
                    << setw(12) << teams[i].name
                    << setw(22) << locationNames[teams[i].location];
                if (teams[i].available) cout << left << setw(20) << "Available";
                else cout << left << setw(20) << ("Busy on " + rid(teams[i].currentEmergency));
                cout << teams[i].completedJobs << "\n";
            }
        }
        cout << "\n  1. Add new rescue team\n  0. Back to main menu\n";
        choice = readInt("  Choice: ", 0, 1);
        if (choice == 1) addTeam();
    } while (choice != 0);
}
// Creates a new rescue team after checking the fixed team-array capacity.
void RescueAI::addTeam() {
    cout << "\n--- Add Rescue Team ---\n";
    if (teamCount >= MAX_TEAMS) {
        cout << "  Team storage is full!\n";
        return;
    }
    cout << "  Enter team name (one word, e.g. Echo): ";
    string name;
    cin >> name;
    printLocationMenu();
    int loc = readInt("  Base location (1-8): ", 1, NUM_LOCATIONS) - 1;
    RescueTeam& t = teams[createTeam(name, loc)];
    cout << "  Team T" << t.id << " (" << t.name << ") added at "
        << locationNames[loc] << ". Status: Available.\n";
}
// Lets the user choose a pending report and assign the nearest available team.
void RescueAI::assignTeamMenu() {
    cout << "\n--- Assign Rescue Team ---\n";
    rebuildHeap();
    if (heapSize == 0) {
        cout << "  No pending emergencies to assign.\n";
        return;
    }
    viewPending();   // show pending reports so the user can choose
    int id = readInt("  Enter report ID number to assign (e.g. 1001): ",1001, nextReportId - 1);
    assignTeamToReport(id);
}
// Marks an assigned report complete and makes its rescue team available again.
void RescueAI::completeEmergency() 
{
    cout << "\n--- Complete Emergency ---\n";
    bool any = false;
    cout << left
        << setw(10) << "ID" << setw(18) << "Type"
        << setw(22) << "Location" << "Assigned Team\n";
    for (int i = 0; i < reportCount; i++) {
        if (reports[i].status == "Assigned") {
            any = true;
            cout << left
                << setw(10) << rid(reports[i].id)
                << setw(18) << reports[i].type
                << setw(22) << locationNames[reports[i].location]
                << "T" << reports[i].assignedTeam << "\n";
        }
    }
    if (!any)
    {
        cout << "  No assigned emergencies to complete.\n";
        return;
    }
    int id = readInt("  Enter report ID number to complete: ",
        1001, nextReportId - 1);
    completeReport(id);
}
// Marks one Assigned report as Completed and frees its team (shared by the menu and the web API).
bool RescueAI::completeReport(int id) {
    int ri = findReportById(id);
    if (ri == -1 || reports[ri].status != "Assigned") {
        cout << "  " << rid(id)
            << " is not in Assigned state. Cannot complete it again.\n";
        return false;
    }
    reports[ri].status = "Completed";
    reports[ri].completedAt = (long long)time(nullptr);
    int ti = findTeamById(reports[ri].assignedTeam);
    if (ti != -1) {
        teams[ti].available = true;              // free the team
        teams[ti].currentEmergency = -1;
        teams[ti].completedJobs++;
        teams[ti].location = reports[ri].location;      // team stays at scene
        cout << "  " << rid(reports[ri].id) << " marked COMPLETED. Team T"
            << teams[ti].id << " (" << teams[ti].name
            << ") is Available again at "
            << locationNames[teams[ti].location] << ".\n";
        logEvent("resolved", reports[ri].id, teams[ti].id,
            rid(reports[ri].id) + " resolved by Team " + teams[ti].name);
    }
    rebuildHeap();
    return true;
}
// Prints every location and the roads connected to it in the adjacency list.
void RescueAI::displayNetwork() {
    cout << "\n--- Faisalabad City Network (SIMULATED sample data) ---\n";
    int links = 0;
    for (int i = 0; i < NUM_LOCATIONS; i++) {
        cout << "  " << locationNames[i] << " connects to:\n";
        for (AdjNode* e = adjList[i]; e != nullptr; e = e->next) {
            cout << "    -- " << e->distance << " km --  "
                << locationNames[e->city] << "\n";
            links++;
        }
    }
    cout << "  Locations: " << NUM_LOCATIONS
        << " | Two-way roads: " << links / 2
        << " (each road listed from both ends)\n";
    cout << "  (All distances are simulated values, not survey data.)\n";
}

// Takes two locations and uses Dijkstra to display their shortest route.
void RescueAI::findShortestRoute() {
    cout << "\n--- Find Shortest Route (Dijkstra) ---\n";
    printLocationMenu();
    int s = readInt("  From location (1-8): ", 1, NUM_LOCATIONS) - 1;
    int d = readInt("  To location   (1-8): ", 1, NUM_LOCATIONS) - 1;
    int parent[NUM_LOCATIONS];
    int dist = dijkstra(s, d, parent);
    if (dist == -1) {
        cout << "  NO ROUTE: " << locationNames[d]
            << " is unreachable from " << locationNames[s] << ".\n";
    }
    else {
        cout << "  Shortest route: ";
        printRoute(parent, d);
        cout << "\n  Total distance: " << dist << " km\n";
    }
}

// Reads a starting location and runs breadth-first graph traversal.
void RescueAI::bfsMenu() {
    cout << "\n--- Explore City Using BFS ---\n";
    printLocationMenu();
    int s = readInt("  Start from location (1-8): ", 1, NUM_LOCATIONS) - 1;
    bfsTraversal(s);
}
// Reads a starting location and runs depth-first graph traversal.
void RescueAI::dfsMenu() {
    cout << "\n--- Explore City Using DFS ---\n";
    printLocationMenu();
    int s = readInt("  Start from location (1-8): ", 1, NUM_LOCATIONS) - 1;
    dfsTraversal(s);
}
// Adds the sample two-way roads that form the simulated Faisalabad city graph.
void RescueAI::buildCityNetwork() {
    addRoad(0, 1, 4);   // Clock Tower   - D-Ground
    addRoad(0, 6, 1);   // Clock Tower   - DHQ Hospital
    addRoad(0, 7, 3);   // Clock Tower   - Ghulam Muhammad Abad
    addRoad(0, 3, 5);   // Clock Tower   - Madina Town
    addRoad(1, 2, 2);   // D-Ground      - Susan Road
    addRoad(1, 4, 2);   // D-Ground      - Jinnah Colony
    addRoad(2, 3, 2);   // Susan Road    - Madina Town
    addRoad(2, 5, 2);   // Susan Road    - Allied Hospital
    addRoad(3, 4, 2);   // Madina Town   - Jinnah Colony
    addRoad(4, 5, 1);   // Jinnah Colony - Allied Hospital
    addRoad(6, 4, 3);   // DHQ Hospital  - Jinnah Colony
}
// Adds an undirected road by inserting one adjacency node at each endpoint.
void RescueAI::addRoad(int a, int b, int d) {         // undirected edge a-b
    AdjNode* n1 = new AdjNode(b, d);        // add b to a's list (head)
    n1->next = adjList[a];
    adjList[a] = n1;
    AdjNode* n2 = new AdjNode(a, d);        // add a to b's list (head)
    n2->next = adjList[b];
    adjList[b] = n2;
}
// Fills and returns a rescue-team record with a new unique team ID.
RescueTeam RescueAI::makeTeam(string name, int loc) {
    RescueTeam t;
    t.id = nextTeamId++;
    t.name = name;
    t.location = loc;
    t.available = true;
    t.currentEmergency = -1;
    t.completedJobs = 0;
    return t;
}
// Creates the four rescue teams that are available when the program starts.
void RescueAI::addDefaultTeams() {
    teams[teamCount++] = makeTeam("Alpha", 0);   // Clock Tower
    teams[teamCount++] = makeTeam("Bravo", 1);   // D-Ground
    teams[teamCount++] = makeTeam("Charlie", 3);   // Madina Town
    teams[teamCount++] = makeTeam("Delta", 5);   // Allied Hospital
}
// Prints all available city locations with numbered choices.
void RescueAI::printLocationMenu() {
    for (int i = 0; i < NUM_LOCATIONS; i++)
        cout << "   " << (i + 1) << ". " << locationNames[i] << "\n";
}
// Searches the report array and returns the matching index, or -1 if absent.
int RescueAI::findReportById(int id) {
    for (int i = 0; i < reportCount; i++)
        if (reports[i].id == id) return i;
    return -1;
}
// Searches the team array and returns the matching index, or -1 if absent.
int RescueAI::findTeamById(int id) {
    for (int i = 0; i < teamCount; i++)
        if (teams[i].id == id) return i;
    return -1;
}
// Returns true when report i should appear above report j in the max-heap.
bool RescueAI::higherPriority(int i, int j) {
    if (reports[i].severity != reports[j].severity)
        return reports[i].severity > reports[j].severity;
    return reports[i].id < reports[j].id;
}
// Swaps two report indexes stored in the heap array.
void RescueAI::heapSwap(int i, int j) {
    int tmp = heapArr[i]; heapArr[i] = heapArr[j]; heapArr[j] = tmp;
}
// Restores max-heap order after insertion by moving an item toward the root.
void RescueAI::siftUp(int i) {                // move new item towards the root
    while (i > 0) {
        int parent = (i - 1) / 2;
        if (higherPriority(heapArr[i], heapArr[parent])) {
            heapSwap(i, parent);
            i = parent;
        }
        else break;
    }
}
// Restores max-heap order after removal by moving an item toward a child.
void RescueAI::siftDown(int i) {              // move root item downwards
    while (true) {
        int l = 2 * i + 1, r = 2 * i + 2, best = i;
        if (l < heapSize && higherPriority(heapArr[l], heapArr[best])) best = l;
        if (r < heapSize && higherPriority(heapArr[r], heapArr[best])) best = r;
        if (best == i) break;
        heapSwap(i, best);
        i = best;
    }
}
// Inserts a report-array index into the max-heap.
void RescueAI::heapPush(int reportIndex) {    // insert a report index
    if (heapSize >= MAX_REPORTS) {
        cout << "  Heap is full!\n";
        return;
    }
    heapArr[heapSize] = reportIndex;
    siftUp(heapSize);
    heapSize++;
}
// Removes and returns the root report index (the highest-priority report).
int RescueAI::heapPop() {                     // remove root; returns index or -1
    if (heapSize == 0) return -1;
    int top = heapArr[0];
    heapArr[0] = heapArr[heapSize - 1];
    heapSize--;
    if (heapSize > 0) siftDown(0);
    return top;
}

// Recreates the heap using only reports whose status is still Pending.
void RescueAI::rebuildHeap() {
    heapSize = 0;
    for (int i = 0; i < reportCount; i++)
        if (reports[i].status == "Pending") heapPush(i);
}
// Finds the minimum total road distance from src to dest; parent stores the route.
int RescueAI::dijkstra(int src, int dest, int parent[]) {
    int  dist[NUM_LOCATIONS];
    bool done[NUM_LOCATIONS];
    // Initially, every location is unreachable and has no parent.
    for (int i = 0; i < NUM_LOCATIONS; i++) {
        dist[i] = INF;
        done[i] = false;
        parent[i] = -1;
    }
    dist[src] = 0;
    // Repeatedly select the unvisited location with the smallest known distance.
    for (int step = 0; step < NUM_LOCATIONS; step++) {
        int u = -1;                       // pick closest unfinished city
        for (int v = 0; v < NUM_LOCATIONS; v++)
            if (!done[v] && (u == -1 || dist[v] < dist[u])) u = v;
        if (u == -1 || dist[u] == INF) break;   // rest is unreachable
        done[u] = true;
        // Relax each road: update a neighbour if this route is shorter.
        for (AdjNode* e = adjList[u]; e != nullptr; e = e->next) {
            if (!done[e->city] && dist[u] + e->distance < dist[e->city]) {
                dist[e->city] = dist[u] + e->distance;
                parent[e->city] = u;
            }
        }
    }
    if (dist[dest] == INF) return -1;     // dest never reached
    return dist[dest];
}
// Follows parent links backward, then prints the route in start-to-destination order.
void RescueAI::printRoute(int parent[], int dest) {
    int path[NUM_LOCATIONS];
    int n = 0;
    for (int v = dest; v != -1; v = parent[v]) path[n++] = v;
    for (int i = n - 1; i >= 0; i--) {
        cout << locationNames[path[i]];
        if (i > 0) cout << " -> ";
    }
}
// Visits reachable locations level by level using a simple array-based queue.
void RescueAI::bfsTraversal(int start) {
    bool visited[NUM_LOCATIONS];
    int  order[NUM_LOCATIONS];
    int  n = bfsCompute(start, order, visited);
    cout << "\nBFS order starting from " << locationNames[start] << ":\n  ";
    for (int i = 0; i < n; i++) {
        if (i > 0) cout << " -> ";
        cout << locationNames[order[i]];
    }
    cout << "\n";
    printUnreachable(visited, start);
}
// The BFS algorithm itself: fills order[] with the visit order and returns how many were visited.
int RescueAI::bfsCompute(int start, int order[], bool visited[]) {
    int  bfsQueue[NUM_LOCATIONS];        // simple array-based queue
    int  frontQ = 0, rearQ = 0;
    for (int i = 0; i < NUM_LOCATIONS; i++) visited[i] = false;
    // Mark the starting location before putting it in the queue.
    visited[start] = true;
    bfsQueue[rearQ++] = start;
    int n = 0;
    while (frontQ < rearQ) {
        int cur = bfsQueue[frontQ++];
        order[n++] = cur;
        for (AdjNode* e = adjList[cur]; e != nullptr; e = e->next) {
            if (!visited[e->city]) {
                visited[e->city] = true;
                bfsQueue[rearQ++] = e->city;
            }
        }
    }
    return n;
}
// Reports whether any city locations were not reached by BFS or DFS.
void RescueAI::printUnreachable(bool visited[], int start) {
    int missing = 0;
    for (int i = 0; i < NUM_LOCATIONS; i++)
        if (!visited[i]) missing++;
    if (missing == 0) {
        cout << "  All " << NUM_LOCATIONS << " locations are reachable from "
            << locationNames[start] << ".\n";
    }
    else {
        cout << "  WARNING - " << missing << " location(s) unreachable from "
            << locationNames[start] << ": ";
        for (int i = 0; i < NUM_LOCATIONS; i++)
            if (!visited[i]) cout << locationNames[i] << "  ";
        cout << "\n";
    }
}
// Recursive DFS helper: marks a location, records it, then explores unvisited neighbours.
void RescueAI::dfsHelper(int city, bool visited[], int order[], int& count) {
    // Mark this location visited and save it in the traversal order.
    visited[city] = true;
    order[count++] = city;
    for (AdjNode* e = adjList[city]; e != nullptr; e = e->next)
        if (!visited[e->city]) dfsHelper(e->city, visited, order, count);
}
// Initializes DFS tracking arrays, starts recursion, and prints the visit order.
void RescueAI::dfsTraversal(int start) {
    bool visited[NUM_LOCATIONS];
    int  order[NUM_LOCATIONS];
    int  count = 0;
    for (int i = 0; i < NUM_LOCATIONS; i++) visited[i] = false;
    dfsHelper(start, visited, order, count);
    cout << "\nDFS order starting from " << locationNames[start] << ":\n  ";
    for (int i = 0; i < count; i++) {
        cout << locationNames[order[i]];
        if (i < count - 1) cout << " -> ";
    }
    cout << "\n";
    printUnreachable(visited, start);
}
// Uses Dijkstra from each available team and assigns the one with the shortest route.
bool RescueAI::assignTeamToReport(int id, AssignResult* out) {
    if (out) { *out = AssignResult(); out->reportId = id; }
    int ri = findReportById(id);
    if (ri == -1) {
        cout << "  No report with ID " << rid(id) << " exists.\n";
        if (out) out->message = "No report with ID " + rid(id) + " exists.";
        return false;
    }
    if (reports[ri].status != "Pending") {           // no double processing
        cout << "  " << rid(id) << " is already " << reports[ri].status
            << ". Cannot process it again.\n";
        if (out) out->message = rid(id) + " is already " + reports[ri].status + ".";
        return false;
    }
    if (teamCount == 0) {
        cout << "  No rescue teams exist yet! Add teams first (menu 6).\n";
        if (out) out->message = "No rescue teams exist yet.";
        return false;
    }

    bool anyFree = false;
    for (int t = 0; t < teamCount; t++)
        if (teams[t].available) { anyFree = true; break; }
    if (!anyFree) {
        cout << "  All rescue teams are currently busy.\n";
        if (out) out->message = "All rescue teams are currently busy.";
        return false;
    }

    // Compare all available teams by running Dijkstra from each team location.
    // The team with the smallest reachable distance will be selected.
    int bestTeam = -1, bestDist = INF;
    int bestParent[NUM_LOCATIONS];
    for (int t = 0; t < teamCount; t++) {
        if (!teams[t].available) continue;
        int parent[NUM_LOCATIONS];
        int d = dijkstra(teams[t].location, reports[ri].location, parent);
        cout << "  Team T" << teams[t].id << " (" << teams[t].name << ") at "
            << locationNames[teams[t].location] << " -> "
            << locationNames[reports[ri].location] << ": ";
        if (d == -1) cout << "UNREACHABLE\n";
        else cout << d << " km\n";
        if (out) { out->candTeamId[out->candCount] = teams[t].id; out->candDist[out->candCount] = d; out->candCount++; }
        if (d != -1 && d < bestDist) {   // ties keep the smaller team id
            bestDist = d;
            bestTeam = t;
            for (int i = 0; i < NUM_LOCATIONS; i++) bestParent[i] = parent[i];
        }
    }

    if (bestTeam == -1) {
        cout << "  No available team can reach the emergency location.\n";
        if (out) out->message = "No available team can reach the emergency location.";
        return false;
    }

    // Update both records so the report is assigned and the team becomes busy.
    reports[ri].status = "Assigned";
    reports[ri].assignedTeam = teams[bestTeam].id;
    reports[ri].assignedAt = (long long)time(nullptr);
    int fromLoc = teams[bestTeam].location;

    teams[bestTeam].available = false;
    teams[bestTeam].currentEmergency = reports[ri].id;

    pendingQueue.removeById(id);     // leaves the pending queue
    rebuildHeap();                   // leaves the priority heap

    cout << "  >>> " << rid(reports[ri].id) << " ASSIGNED to Team T"
        << teams[bestTeam].id << " (" << teams[bestTeam].name << ")\n";
    cout << "  >>> Route: ";
    printRoute(bestParent, reports[ri].location);
    cout << "  (distance " << bestDist << " km)\n";
    if (out) {
        out->ok = true;
        out->teamId = teams[bestTeam].id;
        out->teamName = teams[bestTeam].name;
        out->fromLoc = fromLoc;
        out->toLoc = reports[ri].location;
        out->distance = bestDist;
        out->pathLen = buildPath(bestParent, reports[ri].location, out->path);
    }
    logEvent("dispatched", reports[ri].id, teams[bestTeam].id,
        "Team " + teams[bestTeam].name + " dispatched to " + rid(reports[ri].id) + " (" + to_string(bestDist) + " km)");
    return true;
}

// ---------------------------------------------------------------------------
// Helpers added for the web command centre. They reuse the original data
// structures (queue, heap, adjacency list) exactly as the console menu does.
// ---------------------------------------------------------------------------

// Creates a report, then pushes it into the linked-list queue and the max-heap.
// Returns the report's index in reports[].
int RescueAI::createEmergency(int typeIndex, int loc, int sev, const string& description) {
    Emergency e;
    e.id = nextReportId++;   // unique id, e.g. 1001
    e.type = emergencyTypes[typeIndex];
    e.location = loc;
    e.severity = sev;
    e.status = "Pending";
    e.assignedTeam = -1;
    e.description = description;
    e.reportedAt = (long long)time(nullptr);
    e.assignedAt = 0;
    e.completedAt = 0;
    reports[reportCount++] = e;

    // 1. queue keeps the arrival order of pending reports
    pendingQueue.enqueue(e.id, e.type, locationNames[loc], e.severity);
    // 2. heap gives fast access to the most severe report
    heapPush(reportCount - 1);
    logEvent("reported", e.id, -1, rid(e.id) + " reported: " + e.type + " at " + locationNames[loc]);
    return reportCount - 1;
}

// Creates a rescue team; returns its index in teams[].
int RescueAI::createTeam(const string& name, int loc) {
    RescueTeam t = makeTeam(name, loc);
    teams[teamCount++] = t;
    logEvent("team", -1, t.id, "Team " + t.name + " added at " + locationNames[loc]);
    return teamCount - 1;
}

// Turns Dijkstra's parent[] array into a start->dest list of locations. Returns its length.
int RescueAI::buildPath(const int parent[], int dest, int path[]) {
    int rev[NUM_LOCATIONS];
    int n = 0;
    for (int v = dest; v != -1 && n < NUM_LOCATIONS; v = parent[v]) rev[n++] = v;
    for (int i = 0; i < n; i++) path[i] = rev[n - 1 - i];
    return n;
}

// Adds one entry to the activity-log ring buffer.
void RescueAI::logEvent(const string& kind, int reportId, int teamId, const string& text) {
    EventRec& ev = eventLog[eventCount % MAX_EVENTS];
    ev.t = (long long)time(nullptr);
    ev.kind = kind;
    ev.reportId = reportId;
    ev.teamId = teamId;
    ev.text = text;
    eventCount++;
}

// Returns the system to its start-up state (graph kept, reports/queue/heap cleared, default teams restored).
void RescueAI::clearAll() {
    while (!pendingQueue.isEmpty()) pendingQueue.dequeue();
    reportCount = 0;
    nextReportId = 1001;
    teamCount = 0;
    nextTeamId = 1;
    heapSize = 0;
    eventCount = 0;
    addDefaultTeams();
}
