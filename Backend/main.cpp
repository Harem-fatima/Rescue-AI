#include "RescueAI.h"
#include <iostream>
int main()
{
    // Create the main application object.
    // Its constructor initializes the simulated city network and default teams.
    RescueAI app;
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
    return 0;
}
