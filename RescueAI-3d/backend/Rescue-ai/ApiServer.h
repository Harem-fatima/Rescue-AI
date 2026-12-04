#ifndef API_SERVER_H
#define API_SERVER_H
#include <string>
class RescueAI;

// Starts the local web server (REST API + the RescueAI web front-end).
// Blocks until the server stops. Returns a process exit code.
int runWebServer(RescueAI& app, int port, const std::string& webDir, bool openBrowser);

// Looks for the "frontend" folder (the one that contains index.html) around the current
// directory and the executable. Returns "" if it cannot be found.
std::string findWebDir(const std::string& argv0);
#endif
