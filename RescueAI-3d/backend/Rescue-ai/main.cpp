#include "RescueAI.h"
#include "ApiServer.h"
#include <iostream>
#include <string>
#include <cstdlib>

// Original text-menu program (unchanged). Start it with:  Rescue-ai.exe --console
static void runConsole(RescueAI& app)
{
    cout << "=====================================================\n";
    cout << "   RESCUE AI - Intelligent Disaster Response System\n";
    cout << "   City: Faisalabad, Pakistan (simulated network)\n";
    cout << "=====================================================\n";
    int choice;
    do
    {
        app.showMenu();
        // readInt() is a user-defined helper function.
        // It validates the input and accepts only values from 1 to 13.
        choice = readInt("Enter your choice (1-13): ", 1, 13);
        // eof() checks whether the input stream has ended.
        // This prevents the program from waiting for input that is no longer available.
        if (cin.eof())
            break;
        // Call the function according to the user's menu selection.
        switch (choice)
        {
        case 1:
            app.addEmergency();
            break;

        case 2:
            app.viewAllReports();
            break;

        case 3:
            app.viewPending();
            break;

        case 4:
            app.processHighestPriority();
            break;

        case 5:
            app.viewHeap();
            break;

        case 6:
            app.viewTeamsMenu();
            break;

        case 7:
            app.assignTeamMenu();
            break;

        case 8:
            app.completeEmergency();
            break;

        case 9:
            app.displayNetwork();
            break;

        case 10:
            app.findShortestRoute();
            break;

        case 11:
            app.bfsMenu();
            break;

        case 12:
            app.dfsMenu();
            break;

        case 13:
            cout << "\nShutting down RescueAI. Stay safe!\n";
            break;
        }

    } while (choice != 13);  // Repeat the menu until the user selects Exit.
}

// Default: start the web command centre (REST API + front-end).
// Options:  --console   original text menu
//           --port N    change the port (default 8080)
//           --web DIR   path of the frontend folder (auto-detected by default)
//           --no-browser   do not open the browser automatically
int main(int argc, char* argv[])
{
    bool console = false, openBrowser = true;
    int port = 8080;
    std::string webDir;
    for (int i = 1; i < argc; i++)
    {
        std::string a = argv[i];
        if (a == "--console") console = true;
        else if (a == "--no-browser") openBrowser = false;
        else if (a == "--port" && i + 1 < argc) port = std::atoi(argv[++i]);
        else if (a == "--web" && i + 1 < argc) webDir = argv[++i];
    }
    // Create the main application object.
    // Its constructor initializes the simulated city network and default teams.
    RescueAI app;
    if (console)
    {
        runConsole(app);
        return 0;
    }
    if (webDir.empty()) webDir = findWebDir(argv[0]);
    return runWebServer(app, port, webDir, openBrowser);
}
