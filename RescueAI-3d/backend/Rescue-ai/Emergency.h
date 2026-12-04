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
const int MAX_EVENTS = 300; // Size of the activity-log ring buffer (used by the web API).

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
    // --- Added for the web command centre (original fields above are unchanged) ---
    string description;      // Free-text note entered with the report.
    long long reportedAt;    // Unix time (seconds) when the report was created.
    long long assignedAt;    // Unix time when a team was assigned (0 = not yet).
    long long completedAt;   // Unix time when the report was completed (0 = not yet).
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
