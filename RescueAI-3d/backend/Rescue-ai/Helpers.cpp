
#include "Emergency.h"
#include <iostream>
using namespace std;
// Names of the 8 simulated Faisalabad locations.
// Their indexes are used throughout the city graph.
string locationNames[NUM_LOCATIONS] = {
    "Clock Tower",
    "D-Ground",
    "Susan Road",
    "Madina Town",
    "Jinnah Colony",
    "Allied Hospital",
    "DHQ Hospital",
    "Ghulam Muhammad Abad"
};

// Emergency types available when creating a new report.
string emergencyTypes[NUM_TYPES] = {
    "Fire",
    "Medical",
    "Road Accident",
    "Flood",
    "Building Collapse",
    "Gas Leakage",
    "Other"
};

// Converts a severity number into a readable label.
string severityLabel(int s) {
    if (s == 1) {
        return "Low";
    }
    else if (s == 2) {
        return "Moderate";
    }
    else if (s == 3) {
        return "High";
    }
    else if (s == 4) {
        return "Critical";
    }
    else {
        return "Catastrophic";
    }
}

// Adds E- before a report ID to make it easier to read.
string rid(int id) {
    return "E-" + to_string(id);
}

// Takes integer input and checks whether it is within the allowed range.
int readInt(string msg, int minV, int maxV) {
    int x;

    while (true) {
        cout << msg;

        if (cin >> x) {

            // Accept the number only if it is within the given range.
            if (x >= minV && x <= maxV) {
                return x;
            }

            cout << "Invalid choice! Enter a number from "
                << minV << " to " << maxV << ".\n";
        }
        else {

            // Stop safely if the input stream is closed.
            if (cin.eof()) {
                cout << "Input stream ended.\n";
                return minV;
            }

            cout << "Invalid input! Please type a number.\n";

            // Clear the input error so the user can try again.
            cin.clear();
        }

        // Remove the remaining invalid input from the current line.
        cin.ignore(10000, '\n');
    }
}
