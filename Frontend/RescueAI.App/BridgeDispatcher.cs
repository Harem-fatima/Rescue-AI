using System;
using System.Text;
using System.Text.Json;

namespace RescueAI.App
{
    /// <summary>
    /// Dispatches JSON messages coming from the WebView2 frontend to the native bridge,
    /// and embeds the bridge's raw JSON back into the response. JS sends:
    ///   { "requestId": "r-1", "cmd": "AddEmergency", "args": { ... } }
    /// and receives:
    ///   { "requestId": "r-1", "ok": true, "data": { ...bridge json... } }
    /// </summary>
    internal static class BridgeDispatcher
    {
        public static string Handle(string message)
        {
            string requestId = "r-unknown";
            try
            {
                using JsonDocument doc = JsonDocument.Parse(message);
                JsonElement root = doc.RootElement;
                requestId = SanitizeId(GetString(root, "requestId"));
                string cmd = GetString(root, "cmd");
                JsonElement args = root.TryGetProperty("args", out JsonElement a) ? a : default;

                string raw;
                switch (cmd)
                {
                    case "GetVersion": raw = NativeBridge.GetVersion(); break;
                    case "GetState": raw = NativeBridge.GetState(); break;
                    case "AddEmergency":
                        raw = NativeBridge.AddEmergency(GetInt(args, "type", 1), GetInt(args, "location", 1), GetInt(args, "severity", 3));
                        break;
                    case "EditIncident":
                        raw = NativeBridge.EditIncident(GetInt(args, "reportId", 0), GetInt(args, "type", 1), GetInt(args, "location", 1), GetInt(args, "severity", 3));
                        break;
                    case "CancelIncident": raw = NativeBridge.CancelIncident(GetInt(args, "reportId", 0)); break;
                    case "AssignTeam": raw = NativeBridge.AssignTeam(GetInt(args, "reportId", 0)); break;
                    case "ProcessHighestPriority": raw = NativeBridge.ProcessHighestPriority(); break;
                    case "CompleteEmergency": raw = NativeBridge.CompleteEmergency(GetInt(args, "reportId", 0)); break;
                    case "ShortestPath":
                        raw = NativeBridge.ShortestPath(GetInt(args, "src", 0), GetInt(args, "dest", 1));
                        break;
                    case "Traversal": raw = NativeBridge.Traversal(GetInt(args, "which", 0), GetInt(args, "start", 0)); break;
                    case "AddTeam": raw = NativeBridge.AddTeam(GetString(args, "name"), GetInt(args, "location", 1)); break;
                    case "UpdateTeam": raw = NativeBridge.UpdateTeam(GetInt(args, "teamId", 0), GetString(args, "name"), GetInt(args, "location", 1)); break;
                    case "RemoveTeam": raw = NativeBridge.RemoveTeam(GetInt(args, "teamId", 0)); break;
                    case "SetTeamOffline": raw = NativeBridge.SetTeamOffline(GetInt(args, "teamId", 0), GetBool(args, "offline", true)); break;
                    default:
                        return Error(requestId, "Unknown command: " + (cmd ?? "(null)"));
                }

                // Embed the bridge's raw JSON verbatim.
                return "{\"requestId\":\"" + requestId + "\",\"ok\":true,\"data\":" + raw + "}";
            }
            catch (Exception ex)
            {
                return Error(requestId, "Bridge error: " + ex.Message);
            }
        }

        private static string SanitizeId(string id)
        {
            if (string.IsNullOrWhiteSpace(id)) return "r-unknown";
            var sb = new StringBuilder(id.Length);
            foreach (char c in id)
                if (char.IsLetterOrDigit(c) || c == '-' || c == '_') sb.Append(c);
            return sb.Length == 0 ? "r-unknown" : sb.ToString();
        }

        private static string GetString(JsonElement el, string prop)
        {
            if (el.ValueKind == JsonValueKind.Object && el.TryGetProperty(prop, out JsonElement v))
                return v.ValueKind == JsonValueKind.String ? v.GetString() : v.GetRawText();
            return string.Empty;
        }

        private static int GetInt(JsonElement el, string prop, int fallback)
        {
            if (el.ValueKind == JsonValueKind.Object && el.TryGetProperty(prop, out JsonElement v))
            {
                if (v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out int n)) return n;
                if (v.ValueKind == JsonValueKind.String && int.TryParse(v.GetString(), out int parsed)) return parsed;
            }
            return fallback;
        }

        private static bool GetBool(JsonElement el, string prop, bool fallback)
        {
            if (el.ValueKind == JsonValueKind.Object && el.TryGetProperty(prop, out JsonElement v))
            {
                if (v.ValueKind == JsonValueKind.True) return true;
                if (v.ValueKind == JsonValueKind.False) return false;
                if (v.ValueKind == JsonValueKind.String && bool.TryParse(v.GetString(), out bool b)) return b;
            }
            return fallback;
        }

        private static string Error(string requestId, string message)
        {
            string escaped = JsonSerializer.Serialize(message);
            return "{\"requestId\":\"" + requestId + "\",\"ok\":false,\"error\":" + escaped + "}";
        }
    }
}
