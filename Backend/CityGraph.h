#ifndef CITY_GRAPH_H
#define CITY_GRAPH_H
// Node representing a connected city
class AdjNode 
{
public:
    int city;
    int distance;
    AdjNode* next;
    AdjNode(int c, int d) 
    {
        city = c;
        distance = d;
        next = nullptr;
    }
};
#endif
