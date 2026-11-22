using System;
using System.IO;
using System.Windows;
using System.Windows.Input;
using System.Windows.Media.Imaging;
using Microsoft.Web.WebView2.Core;

namespace RescueAI.App
{
    public partial class MainWindow : Window
    {
        private const string VirtualHost = "rescue.ai";

        public MainWindow()
        {
            InitializeComponent();
            LoadEmblem();
            Loaded += async (_, __) => await InitializeWebViewAsync();
        }

        // =============================================================
        //  Emblem for the title bar (falls back silently if missing)
        // =============================================================
        private void LoadEmblem()
        {
            try
            {
                string p = Path.Combine(AppContext.BaseDirectory, "Web", "assets", "emblem-square.png");
                if (File.Exists(p)) EmblemImage.Source = new BitmapImage(new Uri(p, UriKind.Absolute));
            }
            catch { /* emblem is decorative */ }
        }

        // =============================================================
        //  WebView2 bootstrap: local virtual host -> https://rescue.ai
        // =============================================================
        private async System.Threading.Tasks.Task InitializeWebViewAsync()
        {
            try
            {
                ErrorPanel.Visibility = Visibility.Collapsed;

                // Default user data folder under %LOCALAPPDATA% keeps settings/localStorage persistent
                CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync();
                await WebView.EnsureCoreWebView2Async(env);

                string webRoot = Path.Combine(AppContext.BaseDirectory, "Web");
                if (!Directory.Exists(webRoot))
                    throw new DirectoryNotFoundException("Bundled web assets not found at: " + webRoot);

                WebView.CoreWebView2.SetVirtualHostNameToFolderMapping(
                    VirtualHost, webRoot, CoreWebView2HostResourceAccessKind.Allow);

                CoreWebView2Settings s = WebView.CoreWebView2.Settings;
                s.AreDefaultContextMenusEnabled = false;
                s.IsStatusBarEnabled = false;
                s.IsZoomControlEnabled = true;
                s.AreBrowserAcceleratorKeysEnabled = true;
#if DEBUG
                s.AreDevToolsEnabled = true;
#else
                s.AreDevToolsEnabled = false;
#endif

                WebView.CoreWebView2.WebMessageReceived += WebView_WebMessageReceived;
                WebView.CoreWebView2.NavigationCompleted += (_, __) => PingBackend();
                WebView.CoreWebView2.Navigate($"https://{VirtualHost}/index.html");
            }
            catch (Exception ex)
            {
                ErrorDetail.Text = ex.Message;
                ErrorPanel.Visibility = Visibility.Visible;
                SetLed(false, "BACKEND UNAVAILABLE");
            }
        }

        // =============================================================
        //  Backend LED ping — reflects the REAL native bridge
        // =============================================================
        private void PingBackend()
        {
            try
            {
                string v = NativeBridge.GetVersion();
                bool ok = v.Contains("\"app\":\"RESCUE AI\"");
                SetLed(ok, ok ? "BACKEND ONLINE · C++ CORE" : "BACKEND ERROR");
            }
            catch
            {
                SetLed(false, "BACKEND OFFLINE");
            }
        }

        private void SetLed(bool ok, string text)
        {
            BackendLed.Fill = new System.Windows.Media.SolidColorBrush(
                System.Windows.Media.Color.FromRgb(ok ? (byte)0x2D : (byte)0xE5, ok ? (byte)0xE8 : (byte)0x48, ok ? (byte)0x8F : (byte)0x4D));
            BackendLedText.Text = text;
        }

        // =============================================================
        //  WebMessageReceived -> BridgeDispatcher -> postMessage back
        // =============================================================
        private void WebView_WebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            string response = BridgeDispatcher.Handle(e.WebMessageAsJson);

            // The frontend also sends fire-and-forget "log" pings we can ignore silently.
            try { WebView.CoreWebView2.PostWebMessageAsJson(response); }
            catch { /* view may be tearing down */ }
        }

        // =============================================================
        //  Custom chrome
        // =============================================================
        private void TitleBar_MouseDown(object sender, MouseButtonEventArgs e)
        {
            // Don't start a drag (or double-click maximize) when the press began on a caption button.
            if (IsWithinButton(e.OriginalSource as DependencyObject)) return;

            if (e.ClickCount == 2)
            {
                ToggleMaximize();
                return;
            }
            if (e.ButtonState == MouseButtonState.Pressed)
            {
                try { DragMove(); } catch { /* ignored during state transitions */ }
            }
        }

        private static bool IsWithinButton(DependencyObject d)
        {
            while (d != null)
            {
                if (d is System.Windows.Controls.Button) return true;
                d = (d is System.Windows.Media.Visual || d is System.Windows.Media.Media3D.Visual3D)
                    ? System.Windows.Media.VisualTreeHelper.GetParent(d)
                    : System.Windows.LogicalTreeHelper.GetParent(d);
            }
            return false;
        }

        private void Minimize_Click(object sender, RoutedEventArgs e) => WindowState = WindowState.Minimized;

        private void Maximize_Click(object sender, RoutedEventArgs e) => ToggleMaximize();

        private void ToggleMaximize()
        {
            WindowState = WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized;
            MaximizeButton.Content = WindowState == WindowState.Maximized ? "❐" : "▢";
        }

        private void Close_Click(object sender, RoutedEventArgs e) => Close();

        private async void Retry_Click(object sender, RoutedEventArgs e) => await InitializeWebViewAsync();
    }
}
