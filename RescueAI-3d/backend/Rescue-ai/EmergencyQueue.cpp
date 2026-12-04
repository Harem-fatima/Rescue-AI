#include "EmergencyQueue.h"
#include <iostream>
#include <iomanip>
using namespace std;
// Initialize an empty queue
EmergencyQueue::EmergencyQueue()
{
    front = nullptr;
    rear = nullptr;
}

// Free all dynamically allocated nodes
EmergencyQueue::~EmergencyQueue()
{
    while (!isEmpty()) {
        dequeue();
    }
}
bool EmergencyQueue::isEmpty() 
{
    return front == nullptr;
}

// Insert a new emergency at the rear
void EmergencyQueue::enqueue(int id, string t, string loc, int sev)
{
    QNode* newNode = new QNode(id, t, loc, sev);

    if (rear == nullptr) {
        front = newNode;
        rear = newNode;
    }
    else {
        rear->next = newNode;
        rear = newNode;
    }
}
// Remove the oldest emergency
bool EmergencyQueue::dequeue() 
{
    if (isEmpty()) {
        return false;
    }
    QNode* temp = front;
    front = front->next;
    if (front == nullptr) {
        rear = nullptr;
    }
    delete temp;
    return true;
}
// Remove a specific emergency using its ID
bool EmergencyQueue::removeById(int id) 
{
    QNode* current = front;
    QNode* previous = nullptr;
    while (current != nullptr && current->reportId != id)
    {
        previous = current;
        current = current->next;
    }
    if (current == nullptr) {
        return false;
    }
    if (previous == nullptr) {
        front = current->next;
    }
    else {
        previous->next = current->next;
    }
    if (current == rear) {
        rear = previous;
    }
    delete current;
    return true;
}
// Display all pending emergencies
void EmergencyQueue::display() {
    if (isEmpty()) {
        cout << "Queue is empty. No pending emergencies.\n";
        return;
    }
    cout << left
        << setw(10) << "ID"
        << setw(18) << "Type"
        << setw(22) << "Location"
        << "Severity\n";
    QNode* current = front;
    while (current != nullptr) {
        cout << left
            << setw(10) << rid(current->reportId)
            << setw(18) << current->type
            << setw(22) << current->locationName
            << current->severity
            << " (" << severityLabel(current->severity) << ")\n";
        current = current->next;
    }
}
