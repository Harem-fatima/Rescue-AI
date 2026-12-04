
#ifndef RESCUE_AI_H
#define RESCUE_AI_H

#include "Emergency.h"
#include "EmergencyQueue.h"
#include "CityGraph.h"
#include <string>

// Result of one team-assignment attempt (filled by assignTeamToReport; used by the web API).
struct AssignResult
{
    bool ok;
    string message;                 // Reason when ok == false.
    int reportId, teamId;
    string teamName;
    int fromLoc, toLoc;             // Team's location before dispatch, and the emergency location.
    int distance;                   // Dijkstra distance in km (simulated graph weights).
    int path[NUM_LOCATIONS];        // Route as location indexes, from -> to.
    int pathLen;
    int candTeamId[MAX_TEAMS];      // Every available team that was compared...
    int candDist[MAX_TEAMS];        // ...and its Dijkstra distance (-1 = unreachable).
    int candCount;
    AssignResult() { ok = false; reportId = teamId = fromLoc = toLoc = -1; distance = -1; pathLen = 0; candCount = 0; }
};

// One entry of the activity log (fixed-size ring buffer, no STL containers).
struct EventRec
{
    long long t;
    string kind;       // reported | priority | dispatched | enroute | arrived | resolved | team | reset
    int reportId;
    int teamId;
    string text;
};

// Main class that manages emergencies, teams and city operations.
class RescueAI
{
private:
    // Stores all emergency reports and manages their IDs.
    Emergency reports[MAX_REPORTS];
    int reportCount;
    int nextReportId;

    // Stores rescue teams and manages their IDs.
    RescueTeam teams[MAX_TEAMS];
    int teamCount;
    int nextTeamId;

    // Linked list queue keeps pending emergencies in arrival order.
    EmergencyQueue pendingQueue;

    // Max Heap stores report indexes, not complete emergency records.
    // Higher severity gets priority; older reports win when severity is equal.
    int heapArr[MAX_REPORTS];
    int heapSize;

    // Adjacency list representation of the city graph.
    AdjNode* adjList[NUM_LOCATIONS];

    // Activity log used by the web command centre (ring buffer).
    EventRec eventLog[MAX_EVENTS];
    int eventCount;   // Total events ever logged (index = eventCount % MAX_EVENTS).

public:
    // Initializes the city network and default rescue teams.
    RescueAI();

    // Releases dynamically allocated memory when the object is destroyed.
    ~RescueAI();

    // Main menu and emergency operations.
    void showMenu();
    void addEmergency();
    void viewAllReports();
    void viewPending();
    void processHighestPriority();
    void viewHeap();

    // Rescue team operations.
    void viewTeamsMenu();
    void addTeam();
    void assignTeamMenu();
    void completeEmergency();

    // City network and graph traversal operations.
    void displayNetwork();
    void findShortestRoute();
    void bfsMenu();
    void dfsMenu();

    // ---------- Web API layer (RescueAIApi.cpp) ----------
    // Each call runs the real backend logic above and returns a JSON string.
    string apiState();
    string apiAddEmergency(int typeIndex, int location, int severity, const string& description);
    string apiDispatch(int reportId);          // assignTeamToReport (nearest team by Dijkstra)
    string apiDispatchNext();                  // heap root -> assignTeamToReport
    string apiComplete(int reportId);
    string apiAddTeam(const string& name, int location);
    string apiRoute(int from, int to);         // Dijkstra
    string apiTraverse(bool dfs, int start);   // BFS or DFS
    string apiLogEvent(const string& kind, int reportId, int teamId, const string& text);
    string apiReset();

private:
    // Builds the simulated city network and adds roads between locations.
    void buildCityNetwork();
    void addRoad(int a, int b, int d);

    // Creates and adds the default rescue teams.
    RescueTeam makeTeam(string name, int loc);
    void addDefaultTeams();

    // Helper functions for displaying and finding records.
    void printLocationMenu();
    int findReportById(int id);
    int findTeamById(int id);

    // Refactored pieces shared by the console menu and the web API.
    int  createEmergency(int typeIndex, int loc, int sev, const string& description);
    bool processNext(AssignResult* out);
    bool completeReport(int id);
    int  createTeam(const string& name, int loc);
    int  bfsCompute(int start, int order[], bool visited[]);
    int  buildPath(const int parent[], int dest, int path[]);
    void logEvent(const string& kind, int reportId, int teamId, const string& text);
    void clearAll();
    int  priorityOrder(int ids[]);   // pops a copy of the max-heap to list pending report IDs, highest priority first

    // Max Heap operations.
    bool higherPriority(int i, int j);
    void heapSwap(int i, int j);
    void siftUp(int i);
    void siftDown(int i);
    void heapPush(int reportIndex);
    int heapPop();

    // Rebuilds the heap to match the current pending emergencies.
    void rebuildHeap();

    // Dijkstra finds the shortest route and stores previous locations.
    int dijkstra(int src, int dest, int parent[]);
    void printRoute(int parent[], int dest);

    // BFS explores the graph level by level.
    void bfsTraversal(int start);
    void printUnreachable(bool visited[], int start);

    // DFS explores the graph recursively.
    void dfsHelper(int city, bool visited[], int order[], int& count);
    void dfsTraversal(int start);

    // Assigns an available rescue team to an emergency.
    bool assignTeamToReport(int id, AssignResult* out = nullptr);
};

#endif // RESCUE_AI_H
