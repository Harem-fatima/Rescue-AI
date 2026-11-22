using System;
using System.Runtime.InteropServices;

namespace RescueAI.App
{
    /// <summary>
    /// P/Invoke declarations for RescueAI.Bridge.dll.
    /// The bridge wraps the ORIGINAL Rescue-ai C++ backend (compiled unchanged
    /// into the same DLL). Every function returns a pointer to a static,
    /// null-terminated UTF-8 JSON string owned by the DLL; copy it immediately.
    /// </summary>
    internal static class NativeBridge
    {
        private const string Dll = "RescueAI.Bridge.dll";

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr Ra_GetVersion();

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr Ra_GetState();

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr Ra_AddEmergency(int typeIndex1Based, int locationIndex1Based, int severity);

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr Ra_EditIncident(int reportId, int typeIndex1Based, int locationIndex1Based, int severity);

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr Ra_CancelIncident(int reportId);

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr Ra_AssignTeam(int reportId);

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr Ra_ProcessHighestPriority();

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr Ra_CompleteEmergency(int reportId);

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr Ra_ShortestPath(int srcIndex0Based, int destIndex0Based);

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr Ra_Traversal(int which, int startIndex0Based);

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr Ra_AddTeam([MarshalAs(UnmanagedType.LPUTF8Str)] string teamName, int locationIndex1Based);

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr Ra_UpdateTeam(int teamId, [MarshalAs(UnmanagedType.LPUTF8Str)] string newName, int newLocationIndex1Based);

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr Ra_RemoveTeam(int teamId);

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr Ra_SetTeamOffline(int teamId, int offline);

        private static string Copy(IntPtr p) =>
            p == IntPtr.Zero ? "{\"success\":false,\"message\":\"Bridge returned null\"}" : Marshal.PtrToStringUTF8(p);

        public static string GetVersion() => Copy(Ra_GetVersion());
        public static string GetState() => Copy(Ra_GetState());
        public static string AddEmergency(int type, int location, int severity) => Copy(Ra_AddEmergency(type, location, severity));
        public static string EditIncident(int id, int type, int location, int severity) => Copy(Ra_EditIncident(id, type, location, severity));
        public static string CancelIncident(int id) => Copy(Ra_CancelIncident(id));
        public static string AssignTeam(int id) => Copy(Ra_AssignTeam(id));
        public static string ProcessHighestPriority() => Copy(Ra_ProcessHighestPriority());
        public static string CompleteEmergency(int id) => Copy(Ra_CompleteEmergency(id));
        public static string ShortestPath(int src, int dest) => Copy(Ra_ShortestPath(src, dest));
        public static string Traversal(int which, int start) => Copy(Ra_Traversal(which, start));
        public static string AddTeam(string name, int location1Based) => Copy(Ra_AddTeam(name, location1Based));
        public static string UpdateTeam(int id, string name, int location1Based) => Copy(Ra_UpdateTeam(id, name, location1Based));
        public static string RemoveTeam(int id) => Copy(Ra_RemoveTeam(id));
        public static string SetTeamOffline(int id, bool offline) => Copy(Ra_SetTeamOffline(id, offline ? 1 : 0));
    }
}
