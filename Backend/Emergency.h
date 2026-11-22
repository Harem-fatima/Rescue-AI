#ifndef EMERGENCY_H
#define EMERGENCY_H
#include <string>
using namespace std;
// Fixed limits and values used throughout the system.
const int NUM_LOCATIONS = 8;
const int NUM_TYPES = 7;
const int MAX_REPORTS = 100;
const int MAX_TEAMS = 20;
const int INF = 1000000;  // Used as infinity in Dijkstra's algorithm.

// These arrays are defined in another source file.
extern string locationNames[NUM_LOCATIONS];
extern string emergencyTypes[NUM_TYPES];

// Helper functions defined in Helpers.cpp.
string severityLabel(int s);
string rid(int id);
int readInt(string msg, int minV, int maxV);
// Stores all information about one emergency report.
struct Emergency
{
    int id;
    string type;
    int location;
    int severity;
    string status;
    int assignedTeam;  // -1 means no team is assigned.
};

// Stores the information and current state of a rescue team.
struct RescueTeam
{
    int id;
    string name;
    int location;
    bool available;
    int currentEmergency;  // -1 means the team has no active emergency.
    int completedJobs;
};
#endif // EMERGENCY_H
