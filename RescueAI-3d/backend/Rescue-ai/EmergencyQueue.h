#ifndef EMERGENCY_QUEUE_H
#define EMERGENCY_QUEUE_H
#include "Emergency.h"
// Node of the linked list
class QNode {
public:
    int reportId;
    string type;
    string locationName;
    int severity;
    QNode* next;

    QNode(int id, string t, string loc, int sev) {
        reportId = id;
        type = t;
        locationName = loc;
        severity = sev;
        next = nullptr;
    }
};

// Linked List Queue (FIFO)
class EmergencyQueue {
private:
    QNode* front;
    QNode* rear;

public:
    EmergencyQueue();
    ~EmergencyQueue();
    bool isEmpty();
    void enqueue(int id, string t, string loc, int sev);
    bool dequeue();
    bool removeById(int id);
    void display();
    // Read-only access to the head of the list (used by the web API to list the queue in FIFO order).
    const QNode* getFront() const { return front; }
};

#endif
