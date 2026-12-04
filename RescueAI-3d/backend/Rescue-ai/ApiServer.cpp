// ApiServer.cpp
// Local HTTP server. It exposes the C++ RescueAI object as a small REST API and also
// serves the web front-end, so one program is everything you need to run.
// Uses the single-header library cpp-httplib (httplib.h, MIT licence, included in this folder).
#ifdef _WIN32
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#endif
#include "httplib.h"
#include "ApiServer.h"
#include "RescueAI.h"
#include <mutex>
#include <fstream>
#include <iostream>
#include <cstdlib>

static std::mutex g_lock;   // RescueAI is not thread-safe, so API calls are handled one at a time.

static bool fileExists(const std::string& p)
{
    std::ifstream f(p.c_str());
    return f.good();
}

std::string findWebDir(const std::string& argv0)
{
    std::string exeDir;
    size_t slash = argv0.find_last_of("/\\");
    if (slash != std::string::npos) exeDir = argv0.substr(0, slash + 1);
    const char* ups[] = { "", "../", "../../", "../../../", "../../../../", "../../../../../" };
    const std::string bases[] = { "", exeDir };
    for (int b = 0; b < 2; b++)
        for (int u = 0; u < 6; u++) {
            std::string dir = bases[b] + ups[u] + "frontend";
            if (fileExists(dir + "/index.html")) return dir;
        }
    return "";
}

static int intParam(const httplib::Request& req, const char* key, int def = -1)
{
    if (!req.has_param(key)) return def;
    try { return std::stoi(req.get_param_value(key)); }
    catch (...) { return -9999; }
}

static void sendJson(httplib::Response& res, const std::string& body, int status = 200)
{
    res.status = status;
    res.set_content(body, "application/json; charset=utf-8");
}

int runWebServer(RescueAI& app, int port, const std::string& webDir, bool openBrowser)
{
    httplib::Server svr;
    svr.set_default_headers({ {"Cache-Control", "no-cache"} });

    svr.set_exception_handler([](const httplib::Request&, httplib::Response& res, std::exception_ptr) {
        sendJson(res, "{\"ok\":false,\"error\":\"Internal backend error.\"}", 500);
    });

    svr.Get("/api/health", [](const httplib::Request&, httplib::Response& res) {
        sendJson(res, "{\"ok\":true,\"backend\":\"RescueAI C++\",\"api\":1}");
    });
    svr.Get("/api/state", [&](const httplib::Request&, httplib::Response& res) {
        std::lock_guard<std::mutex> g(g_lock);
        sendJson(res, app.apiState());
    });
    svr.Post("/api/emergency", [&](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> g(g_lock);
        sendJson(res, app.apiAddEmergency(intParam(req, "type"), intParam(req, "location"),
            intParam(req, "severity"), req.get_param_value("description")));
    });
    svr.Post("/api/dispatch", [&](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> g(g_lock);
        sendJson(res, app.apiDispatch(intParam(req, "id")));
    });
    svr.Post("/api/dispatch-next", [&](const httplib::Request&, httplib::Response& res) {
        std::lock_guard<std::mutex> g(g_lock);
        sendJson(res, app.apiDispatchNext());
    });
    svr.Post("/api/complete", [&](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> g(g_lock);
        sendJson(res, app.apiComplete(intParam(req, "id")));
    });
    svr.Post("/api/team", [&](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> g(g_lock);
        sendJson(res, app.apiAddTeam(req.get_param_value("name"), intParam(req, "location")));
    });
    svr.Get("/api/route", [&](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> g(g_lock);
        sendJson(res, app.apiRoute(intParam(req, "from"), intParam(req, "to")));
    });
    svr.Get("/api/traverse", [&](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> g(g_lock);
        sendJson(res, app.apiTraverse(req.get_param_value("algo") == "dfs", intParam(req, "start")));
    });
    svr.Post("/api/event", [&](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> g(g_lock);
        sendJson(res, app.apiLogEvent(req.get_param_value("kind"), intParam(req, "report"), intParam(req, "team"),
            req.get_param_value("text")));
    });
    svr.Post("/api/reset", [&](const httplib::Request&, httplib::Response& res) {
        std::lock_guard<std::mutex> g(g_lock);
        sendJson(res, app.apiReset());
    });

    if (!webDir.empty()) svr.set_mount_point("/", webDir);

    if (!svr.bind_to_port("127.0.0.1", port)) {
        std::cout << "\n[ERROR] Could not listen on port " << port << ". Is RescueAI already running?\n"
                  << "        Close the other window, or start with:  Rescue-ai.exe --port 8081\n";
        return 1;
    }
    std::string url = "http://127.0.0.1:" + std::to_string(port) + "/";
    std::cout << "\n  RescueAI backend is running.\n";
    std::cout << "  Command centre : " << url << "\n";
    std::cout << "  API health     : " << url << "api/health\n";
    std::cout << "  Front-end files: " << (webDir.empty() ? "NOT FOUND (API only)" : webDir) << "\n";
    std::cout << "  Every algorithm trace from the original C++ code is shown in the web UI.\n";
    std::cout << "  Press Ctrl+C or close this window to stop.\n\n";
#ifdef _WIN32
    if (openBrowser && !webDir.empty()) { std::string cmd = "start \"\" \"" + url + "\""; std::system(cmd.c_str()); }
#else
    (void)openBrowser;
#endif
    svr.listen_after_bind();
    return 0;
}
