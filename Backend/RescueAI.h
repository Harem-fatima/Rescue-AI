
#ifndef RESCUE_AI_H
#define RESCUE_AI_H

#include "Emergency.h"
#include "EmergencyQueue.h"
#include "CityGraph.h"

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
    bool assignTeamToReport(int id);
};

#endif // RESCUE_AI_H
