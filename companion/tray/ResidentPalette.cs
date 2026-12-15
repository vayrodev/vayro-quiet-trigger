// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0
//
// Quiet Trigger by VAYRO — v3.0.0 RC5 Resident C# WPF Floating Palette & Aurora Theme Studio
// Compact Keyboard-First Creative UI System:
// - 620 DIP width, 14px outer radius, 16px horizontal inset, 4px rhythm, restrained neutral surfaces + 2px Aurora top bar
// - 54px search row (17.5px query, vector search icon, wrapped 2-line pinned target chip for long paths)
// - Single compact navigation strip with active indicator + separate non-executing Favorite/Refresh hit targets
// - 6-8 visible virtualized recycling rows with category outline glyph, title, context path, LTR shortcuts, and multi-cue states
// - WCAG luminance-aware foreground contrast without mutating user saved HEX colors
// - Preserves all RC4.2 guarantees: single-instance Mutex, --dev-profile isolation, 35ms debounce + generation guard, operationId,
//   multi-monitor DIP clamping, Persian/Arabic/ZWNJ normalization, dynamic RTL, IME safety, pinned target invalidation, and 6 Aurora presets.

using System;
using System.Collections;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Effects;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using System.Windows.Threading;
using IOPath = System.IO.Path;

[assembly: AssemblyTitle("Quiet Trigger Resident Palette")]
[assembly: AssemblyDescription("Quiet Trigger by VAYRO — RC5 Compact Keyboard-First WPF Command Palette")]
[assembly: AssemblyCompany("VAYRO")]
[assembly: AssemblyProduct("Quiet Trigger by VAYRO")]
[assembly: AssemblyVersion("3.0.0.0")]
[assembly: AssemblyFileVersion("3.0.0.0")]
[assembly: AssemblyInformationalVersion("3.0.0-rc.5")]

namespace VayroQuietTrigger.Resident
{
    internal static class NativeWin32
    {
        public const uint MONITOR_DEFAULTTONEAREST = 2;
        public const uint GR_GDIOBJECTS = 0;
        public const uint GR_USEROBJECTS = 1;

        [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
        [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
        [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }

        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
        [DllImport("user32.dll")] public static extern IntPtr MonitorFromPoint(POINT pt, uint dwFlags);
        [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);
        [DllImport("user32.dll")] public static extern uint GetGuiResources(IntPtr hProcess, uint uiFlags);
    }

    internal static class ResidentAclHelper
    {
        public static Mutex CreateCurrentUserMutex(string name, out bool createdNew)
        {
            try
            {
                SecurityIdentifier userSid = WindowsIdentity.GetCurrent().User;
                var sec = new MutexSecurity();
                sec.AddAccessRule(new MutexAccessRule(userSid, MutexRights.FullControl, AccessControlType.Allow));
                return new Mutex(true, name, out createdNew, sec);
            }
            catch { return new Mutex(true, name, out createdNew); }
        }

        public static EventWaitHandle CreateCurrentUserEvent(string name, EventResetMode mode)
        {
            try
            {
                SecurityIdentifier userSid = WindowsIdentity.GetCurrent().User;
                var sec = new EventWaitHandleSecurity();
                sec.AddAccessRule(new EventWaitHandleAccessRule(userSid, EventWaitHandleRights.FullControl, AccessControlType.Allow));
                bool created;
                return new EventWaitHandle(false, mode, name, out created, sec);
            }
            catch { return new EventWaitHandle(false, mode, name); }
        }
    }

    public class AuroraTheme
    {
        public string Preset = "aurora";
        public string Appearance = "dark"; // "dark" | "light" | "auto"
        public string AccentPrimary = "#4EA5FF";
        public string AccentSecondary = "#8A6BFF";
        public string AccentTertiary = "#F062C2";
        public string Background = "#12151E";
        public string Surface = "#181C28";
        public string Selected = "#222A3D";
        public string Border = "#2A3246";
        public double WindowOpacity = 0.96;
        public int CornerRadius = 14;
        public string GlowIntensity = "subtle";
        public string SurfaceStyle = "restrained";
        public string Density = "comfortable";

        public static AuroraTheme FromPreset(string id)
        {
            var t = new AuroraTheme { Preset = (id ?? "aurora").ToLowerInvariant() };
            switch (t.Preset)
            {
                case "ember":
                    t.AccentPrimary = "#FF6B4A"; t.AccentSecondary = "#FFB03B"; t.AccentTertiary = "#FF3D6E";
                    t.Background = "#171316"; t.Surface = "#20191D"; t.Selected = "#2F2227"; t.Border = "#3D2C33";
                    break;
                case "crimson":
                    t.AccentPrimary = "#FF3D5A"; t.AccentSecondary = "#FF7A59"; t.AccentTertiary = "#D938FF";
                    t.Background = "#161115"; t.Surface = "#1F171D"; t.Selected = "#2E1F29"; t.Border = "#3E2936";
                    break;
                case "arctic":
                    t.AccentPrimary = "#38D9FF"; t.AccentSecondary = "#5B8CFF"; t.AccentTertiary = "#7CF5D4";
                    t.Background = "#10161F"; t.Surface = "#161F2C"; t.Selected = "#1E2D40"; t.Border = "#283B52";
                    break;
                case "emerald":
                    t.AccentPrimary = "#32E39B"; t.AccentSecondary = "#2BC4D8"; t.AccentTertiary = "#8AF56E";
                    t.Background = "#101816"; t.Surface = "#16221F"; t.Selected = "#1E302C"; t.Border = "#28403B";
                    break;
                case "monochrome":
                    t.AccentPrimary = "#DCE4F4"; t.AccentSecondary = "#9CA7BD"; t.AccentTertiary = "#6C778F";
                    t.Background = "#131519"; t.Surface = "#1A1D23"; t.Selected = "#252A34"; t.Border = "#333946";
                    break;
                default:
                    t.Preset = "aurora";
                    break;
            }
            return t;
        }

        public static AuroraTheme FromDict(Dictionary<string, object> d)
        {
            if (d == null) return FromPreset("aurora");
            var t = FromPreset(GetStr(d, "preset", "aurora"));
            t.Appearance = GetStr(d, "appearance", t.Appearance);
            t.AccentPrimary = SafeHex(GetStr(d, "accentPrimary", t.AccentPrimary), t.AccentPrimary);
            t.AccentSecondary = SafeHex(GetStr(d, "accentSecondary", t.AccentSecondary), t.AccentSecondary);
            t.AccentTertiary = SafeHex(GetStr(d, "accentTertiary", t.AccentTertiary), t.AccentTertiary);
            t.Background = SafeHex(GetStr(d, "background", t.Background), t.Background);
            t.Surface = SafeHex(GetStr(d, "surface", t.Surface), t.Surface);
            t.Selected = SafeHex(GetStr(d, "selected", t.Selected), t.Selected);
            t.Border = SafeHex(GetStr(d, "border", t.Border), t.Border);
            t.GlowIntensity = GetStr(d, "glowIntensity", t.GlowIntensity);
            t.SurfaceStyle = GetStr(d, "surfaceStyle", t.SurfaceStyle);
            t.Density = GetStr(d, "density", t.Density);
            return t;
        }

        public Dictionary<string, object> ToDict()
        {
            return new Dictionary<string, object>
            {
                { "preset", Preset }, { "appearance", Appearance },
                { "accentPrimary", AccentPrimary }, { "accentSecondary", AccentSecondary }, { "accentTertiary", AccentTertiary },
                { "background", Background }, { "surface", Surface }, { "selected", Selected }, { "border", Border },
                { "windowOpacity", WindowOpacity }, { "cornerRadius", CornerRadius },
                { "glowIntensity", GlowIntensity }, { "surfaceStyle", SurfaceStyle }, { "density", Density }
            };
        }

        public static string SafeHex(string input, string fallback)
        {
            if (string.IsNullOrWhiteSpace(input)) return fallback;
            string s = input.Trim();
            if (Regex.IsMatch(s, "^#[0-9a-fA-F]{6}$")) return s.ToUpperInvariant();
            if (Regex.IsMatch(s, "^#[0-9a-fA-F]{3}$"))
                return ("#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).ToUpperInvariant();
            return fallback;
        }

        public static double RelativeLuminance(Color c)
        {
            double r = SrgbToLinear(c.R / 255.0);
            double g = SrgbToLinear(c.G / 255.0);
            double b = SrgbToLinear(c.B / 255.0);
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        }

        public static double ContrastRatio(Color a, Color b)
        {
            double l1 = RelativeLuminance(a), l2 = RelativeLuminance(b);
            return (Math.Max(l1, l2) + 0.05) / (Math.Min(l1, l2) + 0.05);
        }

        // Picks dark or light ink for maximum WCAG contrast without mutating the user's saved color
        public static string BestInkHex(string bgHex)
        {
            try
            {
                Color c = (Color)ColorConverter.ConvertFromString(bgHex);
                return RelativeLuminance(c) > 0.36 ? "#101522" : "#F5F8FF";
            }
            catch { return "#F5F8FF"; }
        }

        private static double SrgbToLinear(double v) { return v <= 0.03928 ? (v / 12.92) : Math.Pow((v + 0.055) / 1.055, 2.4); }

        private static string GetStr(Dictionary<string, object> d, string k, string def)
        {
            object v;
            return (d != null && d.TryGetValue(k, out v) && v != null && !string.IsNullOrWhiteSpace(Convert.ToString(v)))
                ? Convert.ToString(v) : def;
        }
    }

    public class PaletteItem
    {
        public string Id;
        public string Name;
        public string Category;
        public string Subcategory;
        public string Description;
        public string Shortcut;
        public string Kind; // "command" | "typed_intent" | "layer" | "document" | "personal"
        public bool Destructive;
        public string NonDestructiveTip;
        public bool RequiresDocument;
        public bool RequiresLayer;
        public bool RequiresUnlockedLayer;
        public bool RequiresPixelOrSmartObject;
        public bool RequiresPixelLayer;
        public bool RequiresSelection;
        public bool RequiresGroupLayer;
        public bool RequiresLayerMask;
        public bool RequiresInput;
        public string InputPrompt;
        public bool Ambiguous;
        public bool Allowed = true;
        public string BlockReason;
        public string SearchBlob;
        public Dictionary<string, object> TypedArgs;
        public Dictionary<string, object> Target;
    }

    public sealed class PaletteRowVM
    {
        public PaletteItem Item { get; set; }
        public string CommandId { get; set; }
        public string IconGlyph { get; set; }
        public string TitleText { get; set; }
        public string SubtitleText { get; set; }
        public string StateBadgeText { get; set; }
        public Visibility StateBadgeVisibility { get; set; }
        public Brush StateBadgeBg { get; set; }
        public Brush StateBadgeFg { get; set; }
        public string ShortcutText { get; set; }
        public Visibility ShortcutVisibility { get; set; }
        public double RowOpacity { get; set; }
        public string StarGlyph { get; set; }
        public Brush StarBrush { get; set; }
        public Visibility StarVisibility { get; set; }
        public Brush AccentEdgeBrush { get; set; }
        public Brush TitleBrush { get; set; }
        public Brush SubtitleBrush { get; set; }
        public Brush ShortcutBg { get; set; }
        public Brush ShortcutFg { get; set; }
    }

    public class ResidentPaletteWindow : Window
    {
        private readonly string _baseUrl;
        private readonly string _token;

        [ThreadStatic] private static JavaScriptSerializer _tlsJson;
        private static JavaScriptSerializer ThreadJson
        {
            get { if (_tlsJson == null) _tlsJson = new JavaScriptSerializer { MaxJsonLength = 8 * 1024 * 1024 }; return _tlsJson; }
        }

        private static readonly Dictionary<string, SolidColorBrush> _brushCache = new Dictionary<string, SolidColorBrush>(StringComparer.OrdinalIgnoreCase);

        // Restrained RC5 Chrome Controls
        private readonly Border _outerBorder;
        private readonly Border _topAccentBar;
        private readonly Border _surfaceBorder;
        private readonly Border _searchRowBorder;
        private readonly Border _pinChipRow;
        private readonly TextBlock _pinChipText;
        private readonly Button _pinClearBtn;
        private readonly TextBox _searchBox;
        private readonly TextBlock _searchPlaceholder;
        private readonly Border _bannerBorder;
        private readonly TextBlock _bannerText;
        private readonly Button _btnFav;
        private readonly Button _btnRecent;
        private readonly Button _btnActions;
        private readonly Button _btnRefreshActions;
        private readonly Button _btnRepeat;
        private readonly Button _btnStudio;
        private readonly ComboBox _catCombo;
        private readonly ListBox _resultsList;
        private readonly Border _footerDivider;
        private readonly TextBlock _docFooterText;
        private readonly TextBlock _statusFooterText;
        private readonly List<Button> _navButtons = new List<Button>();

        // Overlays
        private readonly Border _studioOverlay;
        private readonly TextBox _hexPrimaryBox;
        private readonly TextBox _hexSecondaryBox;
        private readonly TextBox _hexBgBox;
        private readonly Border _confirmOverlay;
        private readonly TextBlock _confirmTitle;
        private readonly TextBlock _confirmBody;
        private readonly Border _inputOverlay;
        private readonly TextBlock _inputTitle;
        private readonly TextBox _inputField;

        private readonly ObservableCollection<PaletteRowVM> _rowCollection = new ObservableCollection<PaletteRowVM>();
        private readonly DispatcherTimer _remoteDebounceTimer;
        private string _pendingRemoteQuery = "";
        private int _pendingRemoteGen = 0;

        private AuroraTheme _activeTheme = AuroraTheme.FromPreset("aurora");
        private AuroraTheme _committedTheme = AuroraTheme.FromPreset("aurora");
        private List<PaletteItem> _allCommands = new List<PaletteItem>();
        private List<PaletteItem> _personalCommands = new List<PaletteItem>();
        private List<PaletteItem> _visibleItems = new List<PaletteItem>();
        private HashSet<string> _favorites = new HashSet<string>();
        private List<string> _recentIds = new List<string>();
        private Dictionary<string, object> _liveContext = null;
        private bool _confirmDestructive = true;
        private int _bridgeProtocolVersion = 3;
        private bool _bridgeOnline = true;
        private bool _photoshopConnected = true;

        private string _navFilter = "all";
        private string _catFilter = "All";
        private Dictionary<string, object> _pinnedTarget = null;
        private bool _pinnedTargetInvalid = false;
        private PaletteItem _pendingConfirmItem = null;
        private PaletteItem _pendingInputItem = null;
        private IntPtr _priorForegroundHwnd = IntPtr.Zero;
        private int _queryGeneration = 0;
        private int _resolvedQueryGeneration = 0;
        private int _catalogRevision = 0;
        private int _lastRenderedCatalogRevision = -1;
        private string _lastRenderedKey = null;
        private bool _explicitTargetChosen = false;
        private bool _inFlight = false;
        private bool _imeComposing = false;
        private bool _suppressSearchEvent = false;

        public ResidentPaletteWindow(string baseUrl, string token)
        {
            _baseUrl = baseUrl;
            _token = token;

            Title = "Quiet Trigger by VAYRO";
            Width = 620;
            Height = 524;
            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            Topmost = true;
            ShowInTaskbar = false;
            ResizeMode = ResizeMode.NoResize;
            WindowStartupLocation = WindowStartupLocation.Manual;
            AutomationProperties.SetName(this, "Quiet Trigger Command Palette");

            _remoteDebounceTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(35) };
            _remoteDebounceTimer.Tick += (s, e) =>
            {
                _remoteDebounceTimer.Stop();
                string rq = _pendingRemoteQuery;
                int rg = _pendingRemoteGen;
                if (rg == _queryGeneration && !string.IsNullOrEmpty(rq))
                    ThreadPool.QueueUserWorkItem(_ => ResolveTypedQueryAsync(rq, rg));
            };

            // Restrained outer frame (14px radius, subtle neutral border + shadow, no rainbow slab)
            _outerBorder = new Border
            {
                CornerRadius = new CornerRadius(14),
                BorderThickness = new Thickness(1),
                Margin = new Thickness(10),
                Effect = new DropShadowEffect { BlurRadius = 18, ShadowDepth = 4, Opacity = 0.34, Color = Colors.Black }
            };
            _surfaceBorder = new Border
            {
                CornerRadius = new CornerRadius(13),
                ClipToBounds = true
            };

            var surfaceStack = new DockPanel();
            // Minimal 2px Aurora top accent edge
            _topAccentBar = new Border { Height = 2 };
            DockPanel.SetDock(_topAccentBar, Dock.Top);
            surfaceStack.Children.Add(_topAccentBar);

            var overlayHost = new Grid { Margin = new Thickness(16, 12, 16, 12) };
            var mainGrid = new Grid();
            mainGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // 0: Search row (54px)
            mainGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // 1: Pinned target line (optional)
            mainGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // 2: Compact nav strip
            mainGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // 3: Contextual banner
            mainGrid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) }); // 4: Virtualized results (6-8 rows)
            mainGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // 5: Compact footer

            // 0. Search Row (~54px, 17.5px query, vector search icon, caret)
            _searchRowBorder = new Border
            {
                Height = 52,
                CornerRadius = new CornerRadius(10),
                BorderThickness = new Thickness(1.2),
                Padding = new Thickness(12, 0, 10, 0),
                Margin = new Thickness(0, 0, 0, 8)
            };
            var searchGrid = new Grid();
            searchGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            searchGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

            var searchIcon = new System.Windows.Shapes.Path
            {
                Data = Geometry.Parse("M 7,1 A 6,6 0 1 0 7,13 A 6,6 0 1 0 7,1 Z M 11.5,11.5 L 15,15"),
                Stroke = BrushHex("#7E8CA8"),
                StrokeThickness = 1.6,
                Width = 16,
                Height = 16,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 10, 0)
            };
            Grid.SetColumn(searchIcon, 0);
            searchGrid.Children.Add(searchIcon);

            var inputOverlay = new Grid { VerticalAlignment = VerticalAlignment.Center };
            _searchPlaceholder = new TextBlock
            {
                Text = "Search commands, @layer opacity 35, blur 2.5, #doc...",
                FontFamily = new FontFamily("Segoe UI"),
                FontSize = 15,
                Foreground = BrushHex("#6E7B96"),
                IsHitTestVisible = false,
                VerticalAlignment = VerticalAlignment.Center
            };
            _searchBox = new TextBox
            {
                Background = Brushes.Transparent,
                BorderThickness = new Thickness(0),
                FontFamily = new FontFamily("Segoe UI"),
                FontSize = 17.5,
                VerticalContentAlignment = VerticalAlignment.Center,
                AcceptsReturn = false
            };
            AutomationProperties.SetName(_searchBox, "Command and target search query");
            _searchBox.TextChanged += OnSearchTextChanged;
            TextCompositionManager.AddPreviewTextInputStartHandler(_searchBox, (s, e) => { _imeComposing = true; });
            TextCompositionManager.AddPreviewTextInputHandler(_searchBox, (s, e) => { _imeComposing = false; });
            inputOverlay.Children.Add(_searchPlaceholder);
            inputOverlay.Children.Add(_searchBox);
            Grid.SetColumn(inputOverlay, 1);
            searchGrid.Children.Add(inputOverlay);
            _searchRowBorder.Child = searchGrid;
            Grid.SetRow(_searchRowBorder, 0);
            mainGrid.Children.Add(_searchRowBorder);

            // 1. Optional Pinned Target Line (dedicated compact row so long paths never crush typing room)
            _pinChipText = new TextBlock
            {
                FontFamily = new FontFamily("Segoe UI"),
                FontSize = 12,
                FontWeight = FontWeights.SemiBold,
                TextWrapping = TextWrapping.Wrap,
                VerticalAlignment = VerticalAlignment.Center
            };
            _pinClearBtn = new Button
            {
                Content = "×",
                Background = Brushes.Transparent,
                BorderThickness = new Thickness(0),
                Foreground = BrushHex("#DCEAFF"),
                FontSize = 13,
                Padding = new Thickness(6, 0, 4, 0),
                Cursor = Cursors.Hand,
                ToolTip = "Clear pinned target (Backspace on empty query or Esc)"
            };
            AutomationProperties.SetName(_pinClearBtn, "Clear pinned target");
            _pinClearBtn.Click += (s, e) => ClearPinnedTarget();
            var pinDock = new DockPanel();
            DockPanel.SetDock(_pinClearBtn, Dock.Right);
            pinDock.Children.Add(_pinClearBtn);
            pinDock.Children.Add(_pinChipText);
            _pinChipRow = new Border
            {
                CornerRadius = new CornerRadius(7),
                BorderThickness = new Thickness(1),
                Padding = new Thickness(10, 4, 6, 4),
                Margin = new Thickness(0, 0, 0, 8),
                Visibility = Visibility.Collapsed,
                Child = pinDock
            };
            Grid.SetRow(_pinChipRow, 1);
            mainGrid.Children.Add(_pinChipRow);

            // 2. Single Compact Navigation Strip
            var navDock = new DockPanel { Margin = new Thickness(0, 0, 0, 8) };
            var navRight = new StackPanel { Orientation = Orientation.Horizontal };
            DockPanel.SetDock(navRight, Dock.Right);
            _catCombo = new ComboBox
            {
                Width = 112,
                Height = 26,
                FontFamily = new FontFamily("Segoe UI"),
                FontSize = 11.5,
                Margin = new Thickness(0, 0, 6, 0)
            };
            AutomationProperties.SetName(_catCombo, "Filter by command category");
            foreach (string cat in new[] { "All", "Tools", "Filters", "Adjustments", "Layers", "Selections", "Document", "View", "Export", "Actions" })
                _catCombo.Items.Add(cat);
            _catCombo.SelectedIndex = 0;
            _catCombo.SelectionChanged += (s, e) =>
            {
                _catFilter = Convert.ToString(_catCombo.SelectedItem ?? "All");
                _navFilter = _catFilter.Equals("Actions", StringComparison.OrdinalIgnoreCase) ? "actions" : "all";
                UpdateNavVisuals();
                RenderLocalSearch(_searchBox.Text, true);
            };
            _btnRepeat = MakeNavButton("Repeat", "Repeat Last Successful Command (Ctrl+Shift+R)");
            _btnRepeat.Click += (s, e) => TriggerRepeatLast();
            _btnStudio = MakeNavButton("Theme", "Open VAYRO Aurora Theme Studio");
            _btnStudio.Click += (s, e) => OpenThemeStudio();
            navRight.Children.Add(_catCombo);
            navRight.Children.Add(_btnRepeat);
            navRight.Children.Add(_btnStudio);
            navDock.Children.Add(navRight);

            var navLeft = new StackPanel { Orientation = Orientation.Horizontal };
            _btnFav = MakeNavButton("★ Favorites", "Filter Favorites");
            _btnFav.Click += (s, e) => ToggleNav("favorites");
            _btnRecent = MakeNavButton("Recent", "Filter Recent Commands");
            _btnRecent.Click += (s, e) => ToggleNav("recent");
            _btnActions = MakeNavButton("Actions", "Loaded Photoshop Actions");
            _btnActions.Click += (s, e) => ToggleNav("actions");
            _btnRefreshActions = MakeNavButton("↻", "Refresh Photoshop Actions");
            _btnRefreshActions.Visibility = Visibility.Collapsed;
            _btnRefreshActions.Click += (s, e) => RefreshActionsAsync();
            navLeft.Children.Add(_btnFav);
            navLeft.Children.Add(_btnRecent);
            navLeft.Children.Add(_btnActions);
            navLeft.Children.Add(_btnRefreshActions);
            navDock.Children.Add(navLeft);
            Grid.SetRow(navDock, 2);
            mainGrid.Children.Add(navDock);

            // 3. Inline Contextual Banner (Ambiguity / Offline / Recoverable Error / Invalid Pinned Target)
            _bannerText = new TextBlock
            {
                FontFamily = new FontFamily("Segoe UI"),
                FontSize = 12,
                TextWrapping = TextWrapping.Wrap
            };
            _bannerBorder = new Border
            {
                CornerRadius = new CornerRadius(8),
                BorderThickness = new Thickness(1),
                Padding = new Thickness(10, 6, 10, 6),
                Margin = new Thickness(0, 0, 0, 8),
                Visibility = Visibility.Collapsed,
                Child = _bannerText
            };
            Grid.SetRow(_bannerBorder, 3);
            mainGrid.Children.Add(_bannerBorder);

            // 4. Virtualized Recycling Results List (6-8 visible rows, multi-cue selection, separate star hit target)
            _resultsList = new ListBox
            {
                Background = Brushes.Transparent,
                BorderThickness = new Thickness(0),
                FontFamily = new FontFamily("Segoe UI"),
                HorizontalContentAlignment = HorizontalAlignment.Stretch,
                ItemsSource = _rowCollection,
                ItemTemplate = BuildVirtualizedRowTemplate(),
                ItemContainerStyle = BuildRowContainerStyle()
            };
            AutomationProperties.SetName(_resultsList, "Command and target results");
            VirtualizingStackPanel.SetIsVirtualizing(_resultsList, true);
            VirtualizingStackPanel.SetVirtualizationMode(_resultsList, VirtualizationMode.Recycling);
            ScrollViewer.SetCanContentScroll(_resultsList, true);
            ScrollViewer.SetHorizontalScrollBarVisibility(_resultsList, ScrollBarVisibility.Disabled);
            ScrollViewer.SetVerticalScrollBarVisibility(_resultsList, ScrollBarVisibility.Auto);
            _resultsList.AddHandler(Button.ClickEvent, new RoutedEventHandler(OnRowStarButtonClick));
            _resultsList.MouseDoubleClick += (s, e) => { _explicitTargetChosen = true; ExecuteSelected(); };
            Grid.SetRow(_resultsList, 4);
            mainGrid.Children.Add(_resultsList);

            // 5. Compact Contextual Footer (actual keys + honest live status)
            _footerDivider = new Border { BorderThickness = new Thickness(0, 1, 0, 0), Padding = new Thickness(2, 8, 2, 0), Margin = new Thickness(0, 8, 0, 0) };
            var footerDock = new DockPanel();
            _statusFooterText = new TextBlock
            {
                Text = "↑↓ Select · Tab Pin · ↵ Apply · Esc Hide",
                FontFamily = new FontFamily("Segoe UI"),
                FontSize = 11,
                FlowDirection = FlowDirection.LeftToRight
            };
            DockPanel.SetDock(_statusFooterText, Dock.Right);
            footerDock.Children.Add(_statusFooterText);
            _docFooterText = new TextBlock
            {
                Text = "No open document",
                FontFamily = new FontFamily("Segoe UI"),
                FontSize = 11,
                TextTrimming = TextTrimming.CharacterEllipsis
            };
            footerDock.Children.Add(_docFooterText);
            _footerDivider.Child = footerDock;
            Grid.SetRow(_footerDivider, 5);
            mainGrid.Children.Add(_footerDivider);

            overlayHost.Children.Add(mainGrid);

            // Overlay A: Aurora Theme Studio
            _hexPrimaryBox = new TextBox { Width = 86, Margin = new Thickness(6, 0, 10, 0), Padding = new Thickness(5, 3, 5, 3), Background = BrushHex("#1F2638"), Foreground = BrushHex("#F2F6FF"), BorderBrush = BrushHex("#3A4766") };
            _hexSecondaryBox = new TextBox { Width = 86, Margin = new Thickness(6, 0, 10, 0), Padding = new Thickness(5, 3, 5, 3), Background = BrushHex("#1F2638"), Foreground = BrushHex("#F2F6FF"), BorderBrush = BrushHex("#3A4766") };
            _hexBgBox = new TextBox { Width = 86, Margin = new Thickness(6, 0, 0, 0), Padding = new Thickness(5, 3, 5, 3), Background = BrushHex("#1F2638"), Foreground = BrushHex("#F2F6FF"), BorderBrush = BrushHex("#3A4766") };
            _studioOverlay = BuildThemeStudioOverlay();
            overlayHost.Children.Add(_studioOverlay);

            // Overlay B: Destructive Confirmation Modal
            _confirmTitle = new TextBlock { FontSize = 15, FontWeight = FontWeights.Bold, Foreground = BrushHex("#FF6B81"), Margin = new Thickness(0, 0, 0, 8) };
            _confirmBody = new TextBlock { FontSize = 12.5, Foreground = BrushHex("#E6EEFF"), TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 14) };
            _confirmOverlay = BuildConfirmOverlay();
            overlayHost.Children.Add(_confirmOverlay);

            // Overlay C: Inline Rename / Input Modal
            _inputTitle = new TextBlock { FontSize = 14, FontWeight = FontWeights.SemiBold, Foreground = BrushHex("#F2F6FF"), Margin = new Thickness(0, 0, 0, 8) };
            _inputField = new TextBox { FontSize = 14, Padding = new Thickness(8, 6, 8, 6), Margin = new Thickness(0, 0, 0, 12) };
            _inputOverlay = BuildInputOverlay();
            overlayHost.Children.Add(_inputOverlay);

            surfaceStack.Children.Add(overlayHost);
            _surfaceBorder.Child = surfaceStack;
            _outerBorder.Child = _surfaceBorder;
            Content = _outerBorder;

            ApplyTheme(_activeTheme);
            UpdateNavVisuals();
            PreviewKeyDown += OnPaletteKeyDown;
            Deactivated += (s, e) =>
            {
                if (IsVisible && !_inFlight && _studioOverlay.Visibility != Visibility.Visible &&
                    _confirmOverlay.Visibility != Visibility.Visible && _inputOverlay.Visibility != Visibility.Visible)
                {
                    Hide();
                }
            };
        }

        private static Style BuildRowContainerStyle()
        {
            const string xaml =
                "<Style xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml' TargetType='ListBoxItem'>" +
                "  <Setter Property='Padding' Value='0'/>" +
                "  <Setter Property='Margin' Value='0,2,0,2'/>" +
                "  <Setter Property='HorizontalContentAlignment' Value='Stretch'/>" +
                "  <Setter Property='Background' Value='Transparent'/>" +
                "  <Setter Property='BorderBrush' Value='Transparent'/>" +
                "  <Setter Property='BorderThickness' Value='1'/>" +
                "  <Setter Property='Template'>" +
                "    <Setter.Value>" +
                "      <ControlTemplate TargetType='ListBoxItem'>" +
                "        <Border x:Name='Bd' CornerRadius='8' Background='{TemplateBinding Background}' BorderBrush='{TemplateBinding BorderBrush}' BorderThickness='{TemplateBinding BorderThickness}'>" +
                "          <Grid>" +
                "            <Border x:Name='Edge' Width='3' HorizontalAlignment='Left' CornerRadius='2' Margin='2,6,0,6' Background='#4EA5FF' Visibility='Collapsed'/>" +
                "            <ContentPresenter Margin='10,6,8,6'/>" +
                "          </Grid>" +
                "        </Border>" +
                "        <ControlTemplate.Triggers>" +
                "          <Trigger Property='IsMouseOver' Value='True'>" +
                "            <Setter TargetName='Bd' Property='Background' Value='#1A7C96C8'/>" +
                "          </Trigger>" +
                "          <Trigger Property='IsSelected' Value='True'>" +
                "            <Setter TargetName='Bd' Property='Background' Value='#264EA5FF'/>" +
                "            <Setter TargetName='Bd' Property='BorderBrush' Value='#704EA5FF'/>" +
                "            <Setter TargetName='Edge' Property='Visibility' Value='Visible'/>" +
                "          </Trigger>" +
                "        </ControlTemplate.Triggers>" +
                "      </ControlTemplate>" +
                "    </Setter.Value>" +
                "  </Setter>" +
                "</Style>";
            return (Style)XamlReader.Parse(xaml);
        }

        private static DataTemplate BuildVirtualizedRowTemplate()
        {
            const string xaml =
                "<DataTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation'>" +
                "  <DockPanel Opacity='{Binding RowOpacity}'>" +
                "    <StackPanel DockPanel.Dock='Right' Orientation='Horizontal' VerticalAlignment='Center'>" +
                "      <Border Visibility='{Binding StateBadgeVisibility}' Background='{Binding StateBadgeBg}' CornerRadius='4' Padding='5,1,5,1' Margin='6,0,4,0' VerticalAlignment='Center'>" +
                "        <TextBlock Text='{Binding StateBadgeText}' Foreground='{Binding StateBadgeFg}' FontSize='10' FontWeight='SemiBold'/>" +
                "      </Border>" +
                "      <Border Visibility='{Binding ShortcutVisibility}' Background='{Binding ShortcutBg}' CornerRadius='4' Padding='6,2,6,2' Margin='4,0,2,0' VerticalAlignment='Center' FlowDirection='LeftToRight'>" +
                "        <TextBlock Text='{Binding ShortcutText}' Foreground='{Binding ShortcutFg}' FontSize='10.5' FontFamily='Consolas'/>" +
                "      </Border>" +
                "      <Button Content='{Binding StarGlyph}' Foreground='{Binding StarBrush}' Visibility='{Binding StarVisibility}' " +
                "              Tag='{Binding CommandId}' Background='Transparent' BorderThickness='0' FontSize='13.5' Cursor='Hand' " +
                "              Padding='6,2,4,2' Focusable='False' ToolTip='Toggle Favorite'/>" +
                "    </StackPanel>" +
                "    <TextBlock DockPanel.Dock='Left' Text='{Binding IconGlyph}' Foreground='{Binding AccentEdgeBrush}' FontSize='13' Width='22' VerticalAlignment='Center' TextAlignment='Center' Margin='0,0,8,0'/>" +
                "    <StackPanel VerticalAlignment='Center'>" +
                "      <TextBlock Text='{Binding TitleText}' Foreground='{Binding TitleBrush}' FontWeight='SemiBold' FontSize='13.5' TextTrimming='CharacterEllipsis'/>" +
                "      <TextBlock Text='{Binding SubtitleText}' Foreground='{Binding SubtitleBrush}' FontSize='11.5' TextTrimming='CharacterEllipsis'/>" +
                "    </StackPanel>" +
                "  </DockPanel>" +
                "</DataTemplate>";
            return (DataTemplate)XamlReader.Parse(xaml);
        }

        private void OnRowStarButtonClick(object sender, RoutedEventArgs e)
        {
            var btn = e.OriginalSource as Button;
            if (btn == null) return;
            string cid = btn.Tag as string;
            if (string.IsNullOrEmpty(cid)) return;
            e.Handled = true;
            ToggleFavoriteAsync(cid);
        }

        private Border BuildThemeStudioOverlay()
        {
            var card = new Border
            {
                CornerRadius = new CornerRadius(12),
                Background = BrushHex("#FA141824"),
                BorderBrush = BrushHex("#34405E"),
                BorderThickness = new Thickness(1),
                Padding = new Thickness(16),
                Visibility = Visibility.Collapsed
            };
            var sp = new StackPanel();
            sp.Children.Add(new TextBlock
            {
                Text = "VAYRO AURORA THEME STUDIO",
                FontSize = 13.5,
                FontWeight = FontWeights.Bold,
                Foreground = BrushHex("#F2F6FF"),
                Margin = new Thickness(0, 0, 0, 10)
            });

            var presetPanel = new WrapPanel { Margin = new Thickness(0, 0, 0, 10) };
            foreach (string p in new[] { "aurora", "ember", "crimson", "arctic", "emerald", "monochrome" })
            {
                string pid = p;
                var b = MakeNavButton(char.ToUpper(pid[0]) + pid.Substring(1), "Preview " + pid);
                b.Click += (s, e) =>
                {
                    string keepMode = _activeTheme.Appearance;
                    _activeTheme = AuroraTheme.FromPreset(pid);
                    _activeTheme.Appearance = keepMode;
                    SyncStudioInputs();
                    ApplyTheme(_activeTheme);
                };
                presetPanel.Children.Add(b);
            }
            sp.Children.Add(presetPanel);

            var modeRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 10) };
            var btnDark = MakeNavButton("Dark", "Dark appearance");
            btnDark.Click += (s, e) => { _activeTheme.Appearance = "dark"; ApplyTheme(_activeTheme); };
            var btnLight = MakeNavButton("Light", "Light appearance");
            btnLight.Click += (s, e) => { _activeTheme.Appearance = "light"; ApplyTheme(_activeTheme); };
            var btnAuto = MakeNavButton("Auto", "Follow host appearance");
            btnAuto.Click += (s, e) => { _activeTheme.Appearance = "auto"; ApplyTheme(_activeTheme); };
            var btnReset = MakeNavButton("Reset Preset", "Reset colors to preset defaults");
            btnReset.Click += (s, e) =>
            {
                string keepMode = _activeTheme.Appearance;
                _activeTheme = AuroraTheme.FromPreset(_activeTheme.Preset);
                _activeTheme.Appearance = keepMode;
                SyncStudioInputs();
                ApplyTheme(_activeTheme);
            };
            modeRow.Children.Add(btnDark);
            modeRow.Children.Add(btnLight);
            modeRow.Children.Add(btnAuto);
            modeRow.Children.Add(btnReset);
            sp.Children.Add(modeRow);

            var hexRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 14) };
            hexRow.Children.Add(new TextBlock { Text = "Accent 1:", Foreground = BrushHex("#DCE4F4"), VerticalAlignment = VerticalAlignment.Center, FontSize = 11.5 });
            hexRow.Children.Add(_hexPrimaryBox);
            hexRow.Children.Add(new TextBlock { Text = "Accent 2:", Foreground = BrushHex("#DCE4F4"), VerticalAlignment = VerticalAlignment.Center, FontSize = 11.5 });
            hexRow.Children.Add(_hexSecondaryBox);
            hexRow.Children.Add(new TextBlock { Text = "BG:", Foreground = BrushHex("#DCE4F4"), VerticalAlignment = VerticalAlignment.Center, FontSize = 11.5 });
            hexRow.Children.Add(_hexBgBox);
            sp.Children.Add(hexRow);

            var actRow = new StackPanel { Orientation = Orientation.Horizontal };
            var btnApply = MakeNavButton("Apply & Sync", "Save theme and sync to Photoshop");
            btnApply.Click += (s, e) =>
            {
                _activeTheme.AccentPrimary = AuroraTheme.SafeHex(_hexPrimaryBox.Text, _activeTheme.AccentPrimary);
                _activeTheme.AccentSecondary = AuroraTheme.SafeHex(_hexSecondaryBox.Text, _activeTheme.AccentSecondary);
                _activeTheme.Background = AuroraTheme.SafeHex(_hexBgBox.Text, _activeTheme.Background);
                ApplyTheme(_activeTheme);
                _committedTheme = AuroraTheme.FromDict(_activeTheme.ToDict());
                _studioOverlay.Visibility = Visibility.Collapsed;
                ThreadPool.QueueUserWorkItem(_ => { try { BridgeJson("POST", "/theme", new Dictionary<string, object> { { "theme", _committedTheme.ToDict() } }, 3000); } catch { } });
                _searchBox.Focus();
            };
            var btnCancel = MakeNavButton("Cancel (Esc)", "Revert preview");
            btnCancel.Click += (s, e) => CloseThemeStudio(true);
            actRow.Children.Add(btnApply);
            actRow.Children.Add(btnCancel);
            sp.Children.Add(actRow);

            card.Child = sp;
            return card;
        }

        private Border BuildConfirmOverlay()
        {
            var bg = new Border { Background = BrushHex("#D80A0D16"), CornerRadius = new CornerRadius(12), Visibility = Visibility.Collapsed, Padding = new Thickness(40) };
            var card = new Border { CornerRadius = new CornerRadius(10), Background = BrushHex("#181D2C"), BorderBrush = BrushHex("#FF4D6A"), BorderThickness = new Thickness(1.2), Padding = new Thickness(18), VerticalAlignment = VerticalAlignment.Center };
            var sp = new StackPanel();
            sp.Children.Add(_confirmTitle);
            sp.Children.Add(_confirmBody);
            var btns = new StackPanel { Orientation = Orientation.Horizontal };
            var ok = MakeNavButton("Execute (Enter)", "Confirm destructive action");
            ok.Click += (s, e) => ConfirmPendingDestructive();
            var cancel = MakeNavButton("Cancel (Esc)", "Cancel");
            cancel.Click += (s, e) => { _pendingConfirmItem = null; _confirmOverlay.Visibility = Visibility.Collapsed; _searchBox.Focus(); };
            btns.Children.Add(ok);
            btns.Children.Add(cancel);
            sp.Children.Add(btns);
            card.Child = sp;
            bg.Child = card;
            return bg;
        }

        private Border BuildInputOverlay()
        {
            var bg = new Border { Background = BrushHex("#D80A0D16"), CornerRadius = new CornerRadius(12), Visibility = Visibility.Collapsed, Padding = new Thickness(40) };
            var card = new Border { CornerRadius = new CornerRadius(10), Background = BrushHex("#181D2C"), BorderBrush = BrushHex("#4EA5FF"), BorderThickness = new Thickness(1.2), Padding = new Thickness(18), VerticalAlignment = VerticalAlignment.Center };
            var sp = new StackPanel();
            sp.Children.Add(_inputTitle);
            sp.Children.Add(_inputField);
            var btns = new StackPanel { Orientation = Orientation.Horizontal };
            var ok = MakeNavButton("Apply (Enter)", "Submit value");
            ok.Click += (s, e) => SubmitPendingInput();
            var cancel = MakeNavButton("Cancel (Esc)", "Cancel");
            cancel.Click += (s, e) => { _pendingInputItem = null; _inputOverlay.Visibility = Visibility.Collapsed; _searchBox.Focus(); };
            btns.Children.Add(ok);
            btns.Children.Add(cancel);
            sp.Children.Add(btns);
            card.Child = sp;
            bg.Child = card;
            return bg;
        }

        public void OpenThemeStudio()
        {
            _committedTheme = AuroraTheme.FromDict(_activeTheme.ToDict());
            SyncStudioInputs();
            _studioOverlay.Visibility = Visibility.Visible;
        }

        private void SyncStudioInputs()
        {
            _hexPrimaryBox.Text = _activeTheme.AccentPrimary;
            _hexSecondaryBox.Text = _activeTheme.AccentSecondary;
            _hexBgBox.Text = _activeTheme.Background;
        }

        private void CloseThemeStudio(bool revert)
        {
            if (revert)
            {
                _activeTheme = AuroraTheme.FromDict(_committedTheme.ToDict());
                ApplyTheme(_activeTheme);
            }
            _studioOverlay.Visibility = Visibility.Collapsed;
            _searchBox.Focus();
        }

        private bool IsLightMode()
        {
            return string.Equals(_activeTheme.Appearance, "light", StringComparison.OrdinalIgnoreCase);
        }

        public void ApplyTheme(AuroraTheme t)
        {
            bool isLight = string.Equals(t.Appearance, "light", StringComparison.OrdinalIgnoreCase);
            var grad = new LinearGradientBrush(
                (Color)ColorConverter.ConvertFromString(t.AccentPrimary),
                (Color)ColorConverter.ConvertFromString(t.AccentSecondary), 0.0);
            grad.Freeze();
            _topAccentBar.Background = grad;

            _outerBorder.BorderBrush = BrushHex(isLight ? "#C5CEDF" : "#2D364D");
            _surfaceBorder.Background = BrushHex(isLight ? "#FBFBFD" : t.Background);
            _searchRowBorder.Background = BrushHex(isLight ? "#FFFFFF" : t.Surface);
            _searchRowBorder.BorderBrush = BrushHex(isLight ? "#BDC8DC" : t.Border);
            _searchBox.Foreground = BrushHex(isLight ? "#121722" : "#F3F6FC");
            _searchBox.CaretBrush = BrushHex(t.AccentPrimary);
            _searchPlaceholder.Foreground = BrushHex(isLight ? "#5E6B84" : "#808DA8");

            _pinChipRow.Background = BrushHex(isLight ? "#E6F0FF" : "#1D2A42");
            _pinChipRow.BorderBrush = BrushHex(t.AccentPrimary);
            _pinChipText.Foreground = BrushHex(isLight ? "#10356B" : "#DCEAFF");
            _pinClearBtn.Foreground = BrushHex(isLight ? "#10356B" : "#DCEAFF");

            _footerDivider.BorderBrush = BrushHex(isLight ? "#DDE3EE" : "#242C40");
            _docFooterText.Foreground = BrushHex(isLight ? "#3D4A63" : "#9AA7C2");
            _statusFooterText.Foreground = BrushHex(isLight ? "#4E5C78" : "#8795B3");

            UpdateNavVisuals();
            if (_visibleItems.Count > 0) BindResults(_visibleItems);
        }

        public void PositionOnActiveMonitor()
        {
            try
            {
                NativeWin32.POINT pt;
                if (!NativeWin32.GetCursorPos(out pt)) return;
                IntPtr hMon = NativeWin32.MonitorFromPoint(pt, NativeWin32.MONITOR_DEFAULTTONEAREST);
                var mi = new NativeWin32.MONITORINFO { cbSize = Marshal.SizeOf(typeof(NativeWin32.MONITORINFO)) };
                if (!NativeWin32.GetMonitorInfo(hMon, ref mi)) return;

                double scaleX = 1.0, scaleY = 1.0;
                var src = PresentationSource.FromVisual(this);
                if (src != null && src.CompositionTarget != null)
                {
                    var m = src.CompositionTarget.TransformFromDevice;
                    scaleX = m.M11; scaleY = m.M22;
                }

                double workLeft = mi.rcWork.Left * scaleX;
                double workTop = mi.rcWork.Top * scaleY;
                double workW = (mi.rcWork.Right - mi.rcWork.Left) * scaleX;
                double workH = (mi.rcWork.Bottom - mi.rcWork.Top) * scaleY;

                Width = Math.Min(620.0, Math.Max(420.0, workW - 32.0));
                Height = Math.Min(524.0, Math.Max(360.0, workH - 48.0));

                double targetLeft = workLeft + (workW - Width) / 2.0;
                double targetTop = workTop + Math.Max(24.0, (workH - Height) * 0.24);
                Left = Math.Max(workLeft + 8.0, Math.Min(targetLeft, workLeft + workW - Width - 8.0));
                Top = Math.Max(workTop + 8.0, Math.Min(targetTop, workTop + workH - Height - 8.0));
            }
            catch
            {
                Left = Math.Max(16.0, (SystemParameters.WorkArea.Width - Width) / 2.0);
                Top = Math.Max(24.0, (SystemParameters.WorkArea.Height - Height) * 0.24);
            }
        }

        public void RefreshCatalogAsync()
        {
            ThreadPool.QueueUserWorkItem(_ =>
            {
                try
                {
                    var resp = BridgeJson("GET", "/catalog", null, 2500);
                    if (resp == null) return;
                    int proto = resp.ContainsKey("protocolVersion") ? Convert.ToInt32(resp["protocolVersion"]) : 2;
                    bool psConn = !resp.ContainsKey("photoshopConnected") || GetBool(resp, "photoshopConnected");
                    var ctx = resp.ContainsKey("context") ? resp["context"] as Dictionary<string, object> : null;
                    var themeDict = resp.ContainsKey("theme") ? resp["theme"] as Dictionary<string, object> : null;
                    var settings = resp.ContainsKey("settings") ? resp["settings"] as Dictionary<string, object> : null;

                    var favSet = new HashSet<string>();
                    var rawFavs = resp.ContainsKey("favorites") ? resp["favorites"] as ArrayList : null;
                    if (rawFavs != null) foreach (object f in rawFavs) if (f != null) favSet.Add(Convert.ToString(f));

                    var recList = new List<string>();
                    var rawRecs = resp.ContainsKey("recentCommands") ? resp["recentCommands"] as ArrayList : null;
                    if (rawRecs != null) foreach (object r in rawRecs) if (r != null) recList.Add(Convert.ToString(r));

                    var cmds = new List<PaletteItem>();
                    var rawCmds = resp.ContainsKey("commands") ? resp["commands"] as ArrayList : null;
                    if (rawCmds != null)
                    {
                        foreach (object obj in rawCmds)
                        {
                            var d = obj as Dictionary<string, object>;
                            if (d == null) continue;
                            var it = new PaletteItem
                            {
                                Id = GetStr(d, "id"), Name = GetStr(d, "name"), Category = GetStr(d, "category"),
                                Subcategory = GetStr(d, "subcategory"), Description = GetStr(d, "description"),
                                Shortcut = GetStr(d, "shortcut"), Kind = "command",
                                Destructive = GetBool(d, "destructive"), NonDestructiveTip = GetStr(d, "nonDestructiveTip"),
                                RequiresDocument = GetBool(d, "requiresDocument"), RequiresLayer = GetBool(d, "requiresLayer"),
                                RequiresUnlockedLayer = GetBool(d, "requiresUnlockedLayer"),
                                RequiresPixelOrSmartObject = GetBool(d, "requiresPixelOrSmartObject"),
                                RequiresPixelLayer = GetBool(d, "requiresPixelLayer"),
                                RequiresSelection = GetBool(d, "requiresSelection"),
                                RequiresGroupLayer = GetBool(d, "requiresGroupLayer"),
                                RequiresLayerMask = GetBool(d, "requiresLayerMask"),
                                RequiresInput = GetBool(d, "requiresInput"), InputPrompt = GetStr(d, "inputPrompt")
                            };
                            var blob = new StringBuilder();
                            blob.Append(it.Name).Append(' ').Append(it.Category).Append(' ').Append(it.Description);
                            AppendArray(blob, d, "keywords");
                            AppendArray(blob, d, "aliases");
                            it.SearchBlob = NormalizeSearchText(blob.ToString());
                            cmds.Add(it);
                        }
                    }

                    var pcs = new List<PaletteItem>();
                    var rawPcs = resp.ContainsKey("personalCommands") ? resp["personalCommands"] as ArrayList : null;
                    if (rawPcs != null)
                    {
                        foreach (object po in rawPcs)
                        {
                            var pd = po as Dictionary<string, object>;
                            if (pd == null) continue;
                            var ta = pd.ContainsKey("typedArgs") ? pd["typedArgs"] as Dictionary<string, object> : null;
                            string alias = GetStr(pd, "alias");
                            string cmdId = GetStr(pd, "commandId");
                            pcs.Add(new PaletteItem
                            {
                                Id = cmdId, Name = alias + " → " + cmdId, Category = "Personal",
                                Description = ta != null ? ("Personal (" + Convert.ToString(ta["value"]) + GetStr(ta, "unit") + ")") : "Personal command",
                                Kind = "personal", TypedArgs = ta, SearchBlob = NormalizeSearchText(alias)
                            });
                        }
                    }

                    Dispatcher.BeginInvoke(new Action(() =>
                    {
                        _bridgeOnline = true;
                        _photoshopConnected = psConn;
                        _bridgeProtocolVersion = proto;
                        _liveContext = ctx;
                        _favorites = favSet;
                        _recentIds = recList;
                        _allCommands = cmds;
                        _personalCommands = pcs;
                        _catalogRevision++;
                        ValidatePinnedTargetAgainstContext();
                        if (settings != null && settings.ContainsKey("confirmDestructiveActions"))
                            _confirmDestructive = GetBool(settings, "confirmDestructiveActions");
                        if (themeDict != null && _studioOverlay.Visibility != Visibility.Visible)
                        {
                            _activeTheme = AuroraTheme.FromDict(themeDict);
                            _committedTheme = AuroraTheme.FromDict(themeDict);
                            ApplyTheme(_activeTheme);
                        }
                        UpdateDocFooter();
                        if (IsVisible && string.IsNullOrWhiteSpace(_searchBox.Text))
                            RenderLocalSearch("", false);
                    }));
                }
                catch
                {
                    Dispatcher.BeginInvoke(new Action(() =>
                    {
                        _bridgeOnline = false;
                        UpdateDocFooter();
                    }));
                }
            });
        }

        private void ValidatePinnedTargetAgainstContext()
        {
            if (_pinnedTarget == null || _liveContext == null) return;
            object pinnedDocId;
            if (_pinnedTarget.TryGetValue("documentId", out pinnedDocId) && pinnedDocId != null && _liveContext.ContainsKey("documentId"))
            {
                if (!string.Equals(Convert.ToString(pinnedDocId), Convert.ToString(_liveContext["documentId"]), StringComparison.Ordinal))
                {
                    _pinnedTargetInvalid = true;
                    ShowBanner("Pinned target belongs to another document or was removed. Clear pin (Esc/Backspace) to continue.", true);
                }
            }
        }

        private void UpdateDocFooter()
        {
            if (!_bridgeOnline) { _docFooterText.Text = "Bridge offline — waiting for connection"; return; }
            if (!_photoshopConnected) { _docFooterText.Text = "Photoshop unavailable — open Quiet Trigger panel"; return; }
            if (_liveContext == null || !GetBool(_liveContext, "hasDocument")) { _docFooterText.Text = "No open document"; return; }
            string docName = GetStr(_liveContext, "documentName");
            string lyrName = GetStr(_liveContext, "layerName");
            _docFooterText.Text = string.IsNullOrEmpty(lyrName) ? docName : (docName + "  ·  " + lyrName);
        }

        public void Summon(string initialQuery, bool openStudio)
        {
            _priorForegroundHwnd = NativeWin32.GetForegroundWindow();
            _explicitTargetChosen = false;
            _pendingConfirmItem = null;
            _pendingInputItem = null;
            _confirmOverlay.Visibility = Visibility.Collapsed;
            _inputOverlay.Visibility = Visibility.Collapsed;
            _studioOverlay.Visibility = openStudio ? Visibility.Visible : Visibility.Collapsed;
            if (openStudio) SyncStudioInputs();
            HideBanner();

            string q = initialQuery ?? "";
            _suppressSearchEvent = true;
            _searchBox.Text = q;
            _suppressSearchEvent = false;
            _searchPlaceholder.Visibility = string.IsNullOrEmpty(q) ? Visibility.Visible : Visibility.Collapsed;
            UpdateSearchDirection(q);
            RenderLocalSearch(q, false);

            PositionOnActiveMonitor();
            if (!IsVisible) Show();
            Activate();
            _searchBox.Focus();
            Keyboard.Focus(_searchBox);
            _searchBox.CaretIndex = _searchBox.Text.Length;
            RefreshCatalogAsync();
        }

        public void DismissToPhotoshop()
        {
            _remoteDebounceTimer.Stop();
            Hide();
            if (_priorForegroundHwnd != IntPtr.Zero)
            {
                try { NativeWin32.SetForegroundWindow(_priorForegroundHwnd); } catch { }
            }
        }

        public bool IsSearchFocused { get { return _searchBox.IsKeyboardFocused; } }
        public int VisibleResultCount { get { return _visibleItems.Count; } }

        public bool VerifyCharacterAcceptance()
        {
            string prev = _searchBox.Text;
            _searchBox.Text = prev + "a";
            bool ok = (_searchBox.Text == prev + "a");
            _searchBox.Text = prev;
            return ok;
        }

        public void CaptureScreenshotPng(string filePath)
        {
            UpdateLayout();
            var rtb = new RenderTargetBitmap((int)Math.Ceiling(ActualWidth), (int)Math.Ceiling(ActualHeight), 96, 96, PixelFormats.Pbgra32);
            rtb.Render(this);
            var enc = new PngBitmapEncoder();
            enc.Frames.Add(BitmapFrame.Create(rtb));
            string dir = IOPath.GetDirectoryName(filePath);
            if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) Directory.CreateDirectory(dir);
            using (var fs = new FileStream(filePath, FileMode.Create, FileAccess.Write))
                enc.Save(fs);
        }

        // Deterministic fixture-driven RC5 visual state capture (WPF_OFFSCREEN)
        public void CaptureRc5ShowcaseStates(string outDir)
        {
            var sampleCommands = new List<PaletteItem>
            {
                new PaletteItem { Id="filter.gaussianBlur", Name="Gaussian Blur", Category="Filters", Description="Soften layer with radius in px", Shortcut="Ctrl+G", Kind="command", Allowed=true },
                new PaletteItem { Id="layer.setOpacity", Name="Set Layer Opacity", Category="Layers", Description="Adjust active or @target layer opacity (0-100%)", Shortcut="Op", Kind="command", Allowed=true },
                new PaletteItem { Id="layer.new", Name="New Layer", Category="Layers", Description="Create a new empty pixel layer", Shortcut="Ctrl+Shift+N", Kind="command", Allowed=true },
                new PaletteItem { Id="layer.duplicate", Name="Duplicate Layer", Category="Layers", Description="Duplicate active layer in place", Shortcut="Ctrl+J", Kind="command", Allowed=true },
                new PaletteItem { Id="layer.rename", Name="Rename Layer", Category="Layers", Description="Prompt for a new layer name", Kind="command", RequiresInput=true, Allowed=true },
                new PaletteItem { Id="layer.delete", Name="Delete Layer", Category="Layers", Description="Permanently delete active layer", Kind="command", Destructive=true, NonDestructiveTip="Use Layer Visibility or a Layer Mask to hide non-destructively.", Allowed=true },
                new PaletteItem { Id="adj.curves", Name="Curves Adjustment", Category="Adjustments", Description="Create non-destructive Curves layer", Shortcut="Ctrl+M", Kind="command", Allowed=true }
            };
            _allCommands = sampleCommands;
            _favorites = new HashSet<string> { "filter.gaussianBlur", "layer.new" };
            _liveContext = new Dictionary<string, object> { { "hasDocument", true }, { "hasActiveLayer", true }, { "documentName", "Brand-Poster.psd" }, { "layerName", "Header / Logo" }, { "documentId", 101 } };
            _bridgeOnline = true;
            _photoshopConnected = true;

            Show();
            PositionOnActiveMonitor();

            // 1. Dark default
            _activeTheme = AuroraTheme.FromPreset("aurora"); _activeTheme.Appearance = "dark"; ApplyTheme(_activeTheme);
            _suppressSearchEvent = true; _searchBox.Text = ""; _suppressSearchEvent = false;
            _searchPlaceholder.Visibility = Visibility.Visible; HideBanner(); ClearPinnedTarget();
            UpdateDocFooter(); BindResults(sampleCommands); UpdateLayout();
            CaptureScreenshotPng(IOPath.Combine(outDir, "01-dark-default.png"));

            // 2. Light default
            _activeTheme = AuroraTheme.FromPreset("aurora"); _activeTheme.Appearance = "light"; ApplyTheme(_activeTheme);
            UpdateLayout();
            CaptureScreenshotPng(IOPath.Combine(outDir, "02-light-default.png"));

            // 3. Mixed Persian/English
            _activeTheme = AuroraTheme.FromPreset("aurora"); _activeTheme.Appearance = "dark"; ApplyTheme(_activeTheme);
            _suppressSearchEvent = true; _searchBox.Text = "شفافیت ۵۰ · @\"Brand / لوگو\""; _suppressSearchEvent = false;
            _searchPlaceholder.Visibility = Visibility.Collapsed; UpdateSearchDirection(_searchBox.Text);
            BindResults(new List<PaletteItem> {
                new PaletteItem { Id="layer.setOpacity", Name="Set Layer Opacity → 50%", Category="TARGET", Description="Brand-Poster.psd · Brand / لوگو (1 Undo step)", Shortcut="↵", Kind="typed_intent", Allowed=true }
            });
            UpdateLayout();
            CaptureScreenshotPng(IOPath.Combine(outDir, "03-persian-mixed.png"));

            // 4. Duplicate layer paths (ambiguity guard)
            _suppressSearchEvent = true; _searchBox.Text = "@logo opacity 35"; _suppressSearchEvent = false;
            UpdateSearchDirection(_searchBox.Text);
            BindResults(new List<PaletteItem> {
                new PaletteItem { Id="layer.setOpacity", Name="Set Layer Opacity → 35%", Category="TARGET", Description="Brand-Poster.psd · Brand / Header / Logo (82%)", Kind="typed_intent", Ambiguous=true, Allowed=true },
                new PaletteItem { Id="layer.setOpacity", Name="Set Layer Opacity → 35%", Category="TARGET", Description="Brand-Poster.psd · Brand / Footer / Logo (64%)", Kind="typed_intent", Ambiguous=true, Allowed=true }
            });
            ShowBanner("2 matching layers named \"Logo\". Use ↑↓ to select the exact group path or press Tab to pin.", false);
            UpdateLayout();
            CaptureScreenshotPng(IOPath.Combine(outDir, "04-duplicate-paths.png"));

            // 5. Pinned long target path + typing room
            HideBanner();
            PinTarget(new Dictionary<string, object> { { "expectedPath", "Brand-Poster.psd / Brand / Marketing / Footer / Logo" }, { "documentId", 101 } });
            _suppressSearchEvent = true; _searchBox.Text = "opacity 35"; _suppressSearchEvent = false;
            _searchPlaceholder.Visibility = Visibility.Collapsed; UpdateSearchDirection(_searchBox.Text);
            BindResults(new List<PaletteItem> {
                new PaletteItem { Id="layer.setOpacity", Name="Set Layer Opacity → 35%", Category="PINNED", Description="Brand / Marketing / Footer / Logo (1 Undo step)", Shortcut="↵", Kind="typed_intent", Allowed=true }
            });
            UpdateLayout();
            CaptureScreenshotPng(IOPath.Combine(outDir, "05-pinned-target.png"));

            // 6. Disabled item on locked layer
            ClearPinnedTarget();
            _suppressSearchEvent = true; _searchBox.Text = "blur"; _suppressSearchEvent = false;
            BindResults(new List<PaletteItem> {
                new PaletteItem { Id="filter.gaussianBlur", Name="Gaussian Blur", Category="Filters", Description="Active layer is locked — unlock layer first.", Kind="command", Allowed=false, BlockReason="Active layer is locked." },
                new PaletteItem { Id="layer.duplicate", Name="Duplicate Layer", Category="Layers", Description="Create an unlocked copy to apply filters", Shortcut="Ctrl+J", Kind="command", Allowed=true }
            });
            UpdateLayout();
            CaptureScreenshotPng(IOPath.Combine(outDir, "06-disabled-locked.png"));

            // 7. Offline state
            _bridgeOnline = false; UpdateDocFooter();
            ShowBanner("Bridge offline — waiting for local loopback bridge to reconnect. Query preserved.", true);
            UpdateLayout();
            CaptureScreenshotPng(IOPath.Combine(outDir, "07-offline-state.png"));
            _bridgeOnline = true; UpdateDocFooter(); HideBanner();

            // 8. Confirmation dialog
            _confirmTitle.Text = "Confirm: Delete Layer";
            _confirmBody.Text = "This permanently deletes \"Header / Logo\". Non-destructive tip: hide visibility or use a Layer Mask instead.";
            _confirmOverlay.Visibility = Visibility.Visible;
            UpdateLayout();
            CaptureScreenshotPng(IOPath.Combine(outDir, "08-confirm-dialog.png"));
            _confirmOverlay.Visibility = Visibility.Collapsed;

            // 9. Theme Studio overlay
            OpenThemeStudio();
            UpdateLayout();
            CaptureScreenshotPng(IOPath.Combine(outDir, "09-theme-studio.png"));
            CloseThemeStudio(true);
            Hide();
        }

        private void ToggleNav(string mode)
        {
            _navFilter = (_navFilter == mode) ? "all" : mode;
            UpdateNavVisuals();
            RenderLocalSearch(_searchBox.Text, true);
            _searchBox.Focus();
        }

        private void UpdateNavVisuals()
        {
            bool isLight = IsLightMode();
            Brush idleBg = BrushHex(isLight ? "#EDF1F8" : "#1C2130");
            Brush idleFg = BrushHex(isLight ? "#243047" : "#C8D3E8");
            Brush idleBd = BrushHex(isLight ? "#CFD8E8" : "#2D354A");
            Brush actBg = BrushHex(_activeTheme.AccentPrimary);
            Brush actFg = BrushHex(AuroraTheme.BestInkHex(_activeTheme.AccentPrimary));

            foreach (var b in _navButtons)
            {
                bool active = (b == _btnFav && _navFilter == "favorites") ||
                              (b == _btnRecent && _navFilter == "recent") ||
                              (b == _btnActions && _navFilter == "actions");
                b.Background = active ? actBg : idleBg;
                b.Foreground = active ? actFg : idleFg;
                b.BorderBrush = active ? actBg : idleBd;
                b.FontWeight = active ? FontWeights.SemiBold : FontWeights.Normal;
            }
            _btnRefreshActions.Visibility = (_navFilter == "actions") ? Visibility.Visible : Visibility.Collapsed;
        }

        private void RefreshActionsAsync()
        {
            ShowBanner("Refreshing Photoshop Actions...", false);
            ThreadPool.QueueUserWorkItem(_ =>
            {
                try
                {
                    BridgeJson("POST", "/refresh-actions", new Dictionary<string, object>(), 8000);
                    RefreshCatalogAsync();
                    Dispatcher.BeginInvoke(new Action(HideBanner));
                }
                catch (Exception ex) { Dispatcher.BeginInvoke(new Action(() => ShowBanner("Actions refresh failed: " + ex.Message, true))); }
            });
        }

        private void TriggerRepeatLast()
        {
            if (_inFlight) return;
            if (!_bridgeOnline) { ShowBanner("Bridge offline — cannot repeat command.", true); return; }
            _inFlight = true;
            ThreadPool.QueueUserWorkItem(_ =>
            {
                try
                {
                    var resp = BridgeJson("POST", "/repeat-last", new Dictionary<string, object>(), 16000);
                    var inner = resp != null && resp.ContainsKey("response") ? resp["response"] as Dictionary<string, object> : resp;
                    bool ok = inner != null && Equals(inner["ok"], true);
                    string err = inner != null ? GetStr(inner, "error") : "Nothing to repeat.";
                    Dispatcher.BeginInvoke(new Action(() =>
                    {
                        _inFlight = false;
                        if (ok) DismissToPhotoshop();
                        else ShowBanner(string.IsNullOrEmpty(err) ? "Nothing to repeat." : err, true);
                    }));
                }
                catch (Exception ex) { Dispatcher.BeginInvoke(new Action(() => { _inFlight = false; ShowBanner(ex.Message, true); })); }
            });
        }

        private void PinTarget(Dictionary<string, object> target)
        {
            _pinnedTarget = target;
            _pinnedTargetInvalid = false;
            _pinChipText.Text = "Pinned target: @" + GetStr(target, "expectedPath");
            _pinChipRow.Visibility = Visibility.Visible;
            _searchBox.Text = "";
            _searchBox.Focus();
        }

        private void ClearPinnedTarget()
        {
            _pinnedTarget = null;
            _pinnedTargetInvalid = false;
            _pinChipRow.Visibility = Visibility.Collapsed;
            _pinChipText.Text = "";
            RenderLocalSearch(_searchBox.Text, true);
        }

        private void ShowBanner(string message, bool isError)
        {
            bool isLight = IsLightMode();
            _bannerText.Text = message;
            _bannerText.Foreground = BrushHex(isError ? (isLight ? "#8C172C" : "#FFD6DC") : (isLight ? "#1B3B6F" : "#D6E6FF"));
            _bannerBorder.Background = BrushHex(isError ? (isLight ? "#FDECEF" : "#34FF4D6A") : (isLight ? "#EAF2FF" : "#284EA5FF"));
            _bannerBorder.BorderBrush = BrushHex(isError ? "#E04864" : _activeTheme.AccentPrimary);
            _bannerBorder.Visibility = Visibility.Visible;
        }

        private void HideBanner()
        {
            _bannerText.Text = "";
            _bannerBorder.Visibility = Visibility.Collapsed;
        }

        private void UpdateSearchDirection(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) { _searchBox.FlowDirection = FlowDirection.LeftToRight; return; }
            string t = text.TrimStart();
            if (t.Length > 0 && (t[0] == '@' || t[0] == '#')) { _searchBox.FlowDirection = FlowDirection.LeftToRight; return; }
            char c = t[0];
            bool isRtl = (c >= '\u0600' && c <= '\u06FF') || (c >= '\uFB50' && c <= '\uFDFF') || (c >= '\uFE70' && c <= '\uFEFF');
            _searchBox.FlowDirection = isRtl ? FlowDirection.RightToLeft : FlowDirection.LeftToRight;
        }

        private void OnSearchTextChanged(object sender, TextChangedEventArgs e)
        {
            if (_suppressSearchEvent || _imeComposing) return;
            string raw = _searchBox.Text ?? "";
            _searchPlaceholder.Visibility = string.IsNullOrEmpty(raw) ? Visibility.Visible : Visibility.Collapsed;
            UpdateSearchDirection(raw);
            string q = raw.Trim();
            _explicitTargetChosen = false;
            if (!_pinnedTargetInvalid) HideBanner();
            int gen = Interlocked.Increment(ref _queryGeneration);

            bool looksTypedOrTargeted = q.StartsWith("@") || q.StartsWith("#") || _pinnedTarget != null ||
                Regex.IsMatch(q, @"\s[\d\u06F0-\u06F9\u0660-\u0669""\-\.]");

            if (looksTypedOrTargeted && !string.IsNullOrEmpty(q))
            {
                if (_bridgeProtocolVersion < 3)
                {
                    _resolvedQueryGeneration = gen;
                    BindResults(new List<PaletteItem>());
                    ShowBanner("Incompatible bridge/plugin version (protocol v" + _bridgeProtocolVersion + "). Upgrade to v3.0.0.", true);
                    return;
                }
                _pendingRemoteQuery = q;
                _pendingRemoteGen = gen;
                _remoteDebounceTimer.Stop();
                _remoteDebounceTimer.Start();
            }
            else
            {
                _remoteDebounceTimer.Stop();
                RenderLocalSearch(q, false);
            }
        }

        private void EvaluateAvailability(PaletteItem item)
        {
            item.Allowed = true;
            item.BlockReason = null;
            if (item.Kind != "command" || _liveContext == null) return;
            bool hasDoc = GetBool(_liveContext, "hasDocument");
            bool hasLyr = GetBool(_liveContext, "hasActiveLayer");
            if (item.RequiresDocument && !hasDoc) { item.Allowed = false; item.BlockReason = "Requires an open document."; return; }
            if (item.RequiresLayer && !hasLyr) { item.Allowed = false; item.BlockReason = "No active layer selected."; return; }
            if (item.RequiresUnlockedLayer && GetBool(_liveContext, "isLocked")) { item.Allowed = false; item.BlockReason = "Active layer is locked."; return; }
            if (item.RequiresSelection && !GetBool(_liveContext, "hasSelection")) { item.Allowed = false; item.BlockReason = "Requires an active selection."; return; }
            if (item.RequiresGroupLayer && !GetBool(_liveContext, "isGroupLayer")) { item.Allowed = false; item.BlockReason = "Active layer is not a group."; return; }
            if (item.RequiresLayerMask && !GetBool(_liveContext, "hasLayerMask")) { item.Allowed = false; item.BlockReason = "Requires an active layer mask."; return; }
            if (item.RequiresPixelOrSmartObject && hasLyr && !GetBool(_liveContext, "isPixelLayer") && !GetBool(_liveContext, "isSmartObject"))
            { item.Allowed = false; item.BlockReason = "Requires pixel layer or Smart Object."; return; }
            if (item.RequiresPixelLayer && hasLyr && !GetBool(_liveContext, "isPixelLayer"))
            { item.Allowed = false; item.BlockReason = "Requires a pixel layer."; return; }
        }

        private void RenderLocalSearch(string q, bool force)
        {
            string needle = NormalizeSearchText(q);
            string renderKey = _navFilter + "|" + _catFilter + "|" + needle;
            if (!force && _lastRenderedCatalogRevision == _catalogRevision && _lastRenderedKey == renderKey)
            {
                _resolvedQueryGeneration = _queryGeneration;
                if (_rowCollection.Count > 0 && _resultsList.SelectedIndex < 0) _resultsList.SelectedIndex = 0;
                return;
            }

            var matched = new List<PaletteItem>(64);
            if (!string.IsNullOrEmpty(needle))
            {
                foreach (var pc in _personalCommands)
                    if (pc.SearchBlob != null && pc.SearchBlob.StartsWith(needle, StringComparison.Ordinal)) matched.Add(pc);
            }
            foreach (var c in _allCommands)
            {
                if (_navFilter == "favorites" && !_favorites.Contains(c.Id)) continue;
                if (_navFilter == "recent" && !_recentIds.Contains(c.Id)) continue;
                if (_navFilter == "actions" && !string.Equals(c.Category, "Actions", StringComparison.OrdinalIgnoreCase)) continue;
                if (_catFilter != "All" && !string.Equals(c.Category, _catFilter, StringComparison.OrdinalIgnoreCase)) continue;
                if (string.IsNullOrEmpty(needle) || (c.SearchBlob != null && c.SearchBlob.IndexOf(needle, StringComparison.Ordinal) >= 0))
                {
                    EvaluateAvailability(c);
                    matched.Add(c);
                    if (matched.Count >= 60) break;
                }
            }
            _lastRenderedCatalogRevision = _catalogRevision;
            _lastRenderedKey = renderKey;
            _resolvedQueryGeneration = _queryGeneration;
            BindResults(matched);
        }

        private void ResolveTypedQueryAsync(string q, int gen)
        {
            try
            {
                var reqBody = new Dictionary<string, object> { { "query", q } };
                if (_pinnedTarget != null) reqBody["pinnedTarget"] = _pinnedTarget;
                var parseResp = BridgeJson("POST", "/parse", reqBody, 2500);
                if (gen != _queryGeneration) return;
                if (parseResp == null || !Equals(parseResp["ok"], true)) return;
                var parsed = parseResp["parsed"] as Dictionary<string, object>;
                if (parsed == null) return;
                string kind = GetStr(parsed, "kind");
                if (kind == "plain_search") { Dispatcher.BeginInvoke(new Action(() => { if (gen == _queryGeneration) RenderLocalSearch(q, false); })); return; }
                if (kind == "invalid_input" || kind == "incomplete")
                {
                    var errObj = parsed["error"] as Dictionary<string, object>;
                    string msg = errObj != null ? GetStr(errObj, "messageEn") : "Invalid typed input.";
                    Dispatcher.BeginInvoke(new Action(() => { if (gen == _queryGeneration) { _resolvedQueryGeneration = gen; BindResults(new List<PaletteItem>()); ShowBanner(msg, true); } }));
                    return;
                }
                if (kind == "document_search")
                {
                    var tgt = parsed["target"] as Dictionary<string, object>;
                    string tq = Uri.EscapeDataString(tgt != null ? GetStr(tgt, "normalized") : "");
                    var tResp = BridgeJson("GET", "/targets?kind=document&q=" + tq, null, 8000);
                    if (gen != _queryGeneration) return;
                    var docs = tResp != null ? tResp["documents"] as ArrayList : null;
                    var items = new List<PaletteItem>();
                    if (docs != null)
                        foreach (object dObj in docs)
                        {
                            var d = dObj as Dictionary<string, object>;
                            if (d == null) continue;
                            items.Add(new PaletteItem
                            {
                                Id = "doc.switch." + Convert.ToString(d["id"]), Name = GetStr(d, "name"), Category = "Document",
                                Description = Convert.ToString(d["width"]) + "x" + Convert.ToString(d["height"]) + "px · Enter to switch",
                                Shortcut = "↵", Kind = "document", Target = new Dictionary<string, object> { { "documentId", d["id"] } }
                            });
                        }
                    Dispatcher.BeginInvoke(new Action(() => { if (gen == _queryGeneration) { _resolvedQueryGeneration = gen; BindResults(items); } }));
                    return;
                }
                if (kind == "layer_search")
                {
                    var tgt = parsed["target"] as Dictionary<string, object>;
                    string tq = Uri.EscapeDataString(tgt != null ? GetStr(tgt, "normalized") : "");
                    var tResp = BridgeJson("GET", "/targets?kind=layer&q=" + tq, null, 8000);
                    if (gen != _queryGeneration) return;
                    var layers = tResp != null ? tResp["layers"] as ArrayList : null;
                    var items = new List<PaletteItem>();
                    if (layers != null)
                        foreach (object lObj in layers)
                        {
                            var l = lObj as Dictionary<string, object>;
                            if (l == null) continue;
                            items.Add(new PaletteItem
                            {
                                Id = "layer.select." + Convert.ToString(l["id"]), Name = GetStr(l, "name"), Category = "Layer",
                                Description = GetStr(l, "documentName") + " · " + GetStr(l, "pathDisplay"),
                                Shortcut = "Tab Pin", Kind = "layer",
                                Target = new Dictionary<string, object>
                                {
                                    { "prefix", "@" }, { "id", l["id"] }, { "documentId", l["documentId"] }, { "layerId", l["id"] },
                                    { "expectedName", GetStr(l, "name") }, { "expectedPath", GetStr(l, "pathDisplay") }
                                }
                            });
                        }
                    Dispatcher.BeginInvoke(new Action(() => { if (gen == _queryGeneration) { _resolvedQueryGeneration = gen; BindResults(items); } }));
                    return;
                }
                if (kind == "valid_intent")
                {
                    var spec = parsed["commandSpec"] as Dictionary<string, object>;
                    var arg = parsed["arg"] as Dictionary<string, object>;
                    var target = parsed["target"] as Dictionary<string, object>;
                    string cmdId = spec != null ? GetStr(spec, "id") : "";
                    string cmdName = spec != null ? GetStr(spec, "name") : cmdId;
                    string valStr = arg != null ? Convert.ToString(arg["value"]) + GetStr(arg, "unit") : "";
                    var items = new List<PaletteItem>();
                    string banner = null;

                    if (_pinnedTarget != null)
                    {
                        items.Add(new PaletteItem
                        {
                            Id = cmdId, Name = cmdName + " → " + valStr, Category = "PINNED",
                            Description = GetStr(_pinnedTarget, "expectedPath") + " (1 Undo step)",
                            Shortcut = "↵", Kind = "typed_intent", Ambiguous = false,
                            TypedArgs = new Dictionary<string, object> { { "value", arg["value"] }, { "unit", GetStr(arg, "unit") } },
                            Target = _pinnedTarget
                        });
                    }
                    else if (target != null && GetStr(target, "prefix") == "@")
                    {
                        string tq = Uri.EscapeDataString(GetStr(target, "normalized"));
                        var tResp = BridgeJson("GET", "/targets?kind=layer&q=" + tq, null, 8000);
                        if (gen != _queryGeneration) return;
                        var layers = tResp != null ? tResp["layers"] as ArrayList : null;
                        bool amb = layers != null && layers.Count > 1;
                        if (amb) banner = layers.Count + " matching layers found. Use ↑↓ to choose the exact group path.";
                        if (layers != null)
                            foreach (object lo in layers)
                            {
                                var l = lo as Dictionary<string, object>;
                                if (l == null) continue;
                                items.Add(new PaletteItem
                                {
                                    Id = cmdId, Name = cmdName + " → " + valStr, Category = "TARGET",
                                    Description = GetStr(l, "documentName") + " · " + GetStr(l, "pathDisplay"),
                                    Shortcut = "↵", Kind = "typed_intent", Ambiguous = amb,
                                    TypedArgs = new Dictionary<string, object> { { "value", arg["value"] }, { "unit", GetStr(arg, "unit") } },
                                    Target = new Dictionary<string, object>
                                    {
                                        { "prefix", "@" }, { "id", l["id"] }, { "documentId", l["documentId"] }, { "layerId", l["id"] },
                                        { "expectedName", GetStr(l, "name") }, { "expectedPath", GetStr(l, "pathDisplay") }
                                    }
                                });
                            }
                    }
                    else
                    {
                        items.Add(new PaletteItem
                        {
                            Id = cmdId, Name = cmdName + " → " + valStr, Category = "TYPED",
                            Description = "Apply to active target (1 Undo step)",
                            Shortcut = "↵", Kind = "typed_intent", Ambiguous = false,
                            TypedArgs = new Dictionary<string, object> { { "value", arg["value"] }, { "unit", GetStr(arg, "unit") } },
                            Target = null
                        });
                    }

                    Dispatcher.BeginInvoke(new Action(() =>
                    {
                        if (gen != _queryGeneration) return;
                        _resolvedQueryGeneration = gen;
                        BindResults(items);
                        if (banner != null) ShowBanner(banner, false);
                    }));
                }
            }
            catch (Exception ex)
            {
                Dispatcher.BeginInvoke(new Action(() =>
                {
                    if (gen != _queryGeneration) return;
                    _bridgeOnline = false;
                    UpdateDocFooter();
                    ShowBanner("Bridge unreachable: " + ex.Message + " (query preserved)", true);
                }));
            }
        }

        private static string IconForCategory(string cat, string kind)
        {
            if (kind == "layer" || kind == "typed_intent") return "◎";
            if (kind == "document") return "▣";
            if (kind == "personal") return "⚡";
            switch ((cat ?? "").ToLowerInvariant())
            {
                case "filters": return "◈";
                case "layers": return "▤";
                case "adjustments": return "◐";
                case "tools": return "✎";
                case "selections": return "⬚";
                case "actions": return "▶";
                case "export": return "↗";
                default: return "◇";
            }
        }

        private void BindResults(List<PaletteItem> items)
        {
            _visibleItems = items;
            _rowCollection.Clear();
            bool isLight = IsLightMode();
            Brush goldBrush = BrushHex("#E6A428");
            Brush mutedStar = BrushHex(isLight ? "#8C98B0" : "#5F6D88");
            Brush titleBrush = BrushHex(isLight ? "#121722" : "#F0F4FC");
            Brush subBrush = BrushHex(isLight ? "#4B5872" : "#93A1BD");
            Brush accentBrush = BrushHex(_activeTheme.AccentPrimary);
            Brush scBg = BrushHex(isLight ? "#E8EDF6" : "#22293C");
            Brush scFg = BrushHex(isLight ? "#2E3B54" : "#B8C5DF");
            Brush warnBg = BrushHex(isLight ? "#FDE7EC" : "#38FF4D6A");
            Brush warnFg = BrushHex(isLight ? "#9E1B32" : "#FF8FA2");
            Brush disBg = BrushHex(isLight ? "#EBEEF5" : "#242A3A");
            Brush disFg = BrushHex(isLight ? "#5B667D" : "#8F9BB5");

            foreach (var it in items)
            {
                bool isCmd = (it.Kind == "command");
                bool isFav = isCmd && _favorites.Contains(it.Id);
                string badgeText = !it.Allowed ? "Unavailable" : (it.Destructive ? "Destructive" : (it.Ambiguous ? "Choose Path" : ""));
                bool showBadge = !string.IsNullOrEmpty(badgeText);
                _rowCollection.Add(new PaletteRowVM
                {
                    Item = it,
                    CommandId = isCmd ? it.Id : null,
                    IconGlyph = IconForCategory(it.Category, it.Kind),
                    TitleText = it.Name,
                    SubtitleText = it.Allowed ? (it.Category + " · " + it.Description) : ("Unavailable: " + it.BlockReason),
                    StateBadgeText = badgeText,
                    StateBadgeVisibility = showBadge ? Visibility.Visible : Visibility.Collapsed,
                    StateBadgeBg = !it.Allowed ? disBg : warnBg,
                    StateBadgeFg = !it.Allowed ? disFg : warnFg,
                    ShortcutText = it.Shortcut ?? "",
                    ShortcutVisibility = string.IsNullOrEmpty(it.Shortcut) ? Visibility.Collapsed : Visibility.Visible,
                    RowOpacity = it.Allowed ? 1.0 : 0.56,
                    StarGlyph = isFav ? "★" : "☆",
                    StarBrush = isFav ? goldBrush : mutedStar,
                    StarVisibility = isCmd ? Visibility.Visible : Visibility.Collapsed,
                    AccentEdgeBrush = accentBrush,
                    TitleBrush = titleBrush,
                    SubtitleBrush = subBrush,
                    ShortcutBg = scBg,
                    ShortcutFg = scFg
                });
            }
            if (_rowCollection.Count > 0) _resultsList.SelectedIndex = 0;
        }

        private void ToggleFavoriteAsync(string commandId)
        {
            ThreadPool.QueueUserWorkItem(_ =>
            {
                try { BridgeJson("POST", "/favorite", new Dictionary<string, object> { { "commandId", commandId } }, 5000); RefreshCatalogAsync(); }
                catch { }
            });
        }

        private void OnPaletteKeyDown(object sender, KeyEventArgs e)
        {
            if (_imeComposing || e.Key == Key.ImeProcessed) { if (e.Key == Key.Escape) _imeComposing = false; return; }
            if (_confirmOverlay.Visibility == Visibility.Visible)
            {
                if (e.Key == Key.Escape) { e.Handled = true; _pendingConfirmItem = null; _confirmOverlay.Visibility = Visibility.Collapsed; _searchBox.Focus(); }
                else if (e.Key == Key.Return && !e.IsRepeat) { e.Handled = true; ConfirmPendingDestructive(); }
                return;
            }
            if (_inputOverlay.Visibility == Visibility.Visible)
            {
                if (e.Key == Key.Escape) { e.Handled = true; _pendingInputItem = null; _inputOverlay.Visibility = Visibility.Collapsed; _searchBox.Focus(); }
                else if (e.Key == Key.Return && !e.IsRepeat) { e.Handled = true; SubmitPendingInput(); }
                return;
            }
            if (_studioOverlay.Visibility == Visibility.Visible)
            {
                if (e.Key == Key.Escape) { e.Handled = true; CloseThemeStudio(true); }
                return;
            }
            if ((Keyboard.Modifiers & (ModifierKeys.Control | ModifierKeys.Shift)) == (ModifierKeys.Control | ModifierKeys.Shift) && e.Key == Key.R && !e.IsRepeat)
            { e.Handled = true; TriggerRepeatLast(); return; }
            if (e.Key == Key.Back && string.IsNullOrEmpty(_searchBox.Text) && _pinnedTarget != null)
            { e.Handled = true; ClearPinnedTarget(); return; }
            if (e.Key == Key.Escape)
            {
                e.Handled = true;
                if (!string.IsNullOrEmpty(_searchBox.Text)) _searchBox.Text = "";
                else if (_pinnedTarget != null) ClearPinnedTarget();
                else DismissToPhotoshop();
                return;
            }
            if (e.Key == Key.Tab)
            {
                e.Handled = true;
                bool shift = (Keyboard.Modifiers & ModifierKeys.Shift) == ModifierKeys.Shift;
                if (!shift)
                {
                    int idx = _resultsList.SelectedIndex;
                    if (idx >= 0 && idx < _visibleItems.Count)
                    {
                        var cur = _visibleItems[idx];
                        if ((cur.Kind == "layer" || cur.Kind == "typed_intent") && cur.Target != null) { PinTarget(cur.Target); return; }
                    }
                    ToggleNav(_navFilter == "all" ? "favorites" : (_navFilter == "favorites" ? "recent" : (_navFilter == "recent" ? "actions" : "all")));
                }
                else
                {
                    ToggleNav(_navFilter == "all" ? "actions" : (_navFilter == "actions" ? "recent" : (_navFilter == "recent" ? "favorites" : "all")));
                }
                return;
            }
            if (e.Key == Key.Down && _rowCollection.Count > 0)
            { e.Handled = true; _resultsList.SelectedIndex = (_resultsList.SelectedIndex + 1) % _rowCollection.Count; _resultsList.ScrollIntoView(_resultsList.SelectedItem); _explicitTargetChosen = true; return; }
            if (e.Key == Key.Up && _rowCollection.Count > 0)
            { e.Handled = true; _resultsList.SelectedIndex = (_resultsList.SelectedIndex - 1 + _rowCollection.Count) % _rowCollection.Count; _resultsList.ScrollIntoView(_resultsList.SelectedItem); _explicitTargetChosen = true; return; }
            if (e.Key == Key.Return)
            { e.Handled = true; if (!e.IsRepeat) ExecuteSelected(); }
        }

        private void ExecuteSelected()
        {
            if (_inFlight) return;
            int idx = _resultsList.SelectedIndex;
            if (idx < 0 || idx >= _visibleItems.Count) return;
            var item = _visibleItems[idx];

            if (!_bridgeOnline) { ShowBanner("Bridge offline — cannot execute command. Query preserved.", true); return; }
            if (_pinnedTargetInvalid) { ShowBanner("Pinned target is no longer valid — clear pin (Esc/Backspace) first.", true); return; }
            if (_remoteDebounceTimer.IsEnabled || _resolvedQueryGeneration != _queryGeneration)
            { ShowBanner("Resolving latest query/target — wait a moment before pressing Enter.", false); return; }
            if (!item.Allowed) { ShowBanner(item.Name + ": " + item.BlockReason, true); return; }
            if (item.Kind == "layer" || item.Kind == "document") { DispatchSelectTarget(item); return; }
            if (item.Kind == "typed_intent" && item.Ambiguous && !_explicitTargetChosen)
            { ShowBanner("Multiple matching layers found. Use ↑↓ to select the exact group path first.", false); return; }
            if (item.Kind == "command" && item.RequiresInput)
            {
                _pendingInputItem = item;
                _inputTitle.Text = string.IsNullOrEmpty(item.InputPrompt) ? item.Name : item.InputPrompt;
                _inputField.Text = _liveContext != null ? GetStr(_liveContext, "layerName") : "";
                _inputOverlay.Visibility = Visibility.Visible;
                _inputField.Focus();
                _inputField.SelectAll();
                return;
            }
            if (item.Kind == "command" && item.Destructive && _confirmDestructive)
            {
                _pendingConfirmItem = item;
                _confirmTitle.Text = "Confirm: " + item.Name;
                _confirmBody.Text = string.IsNullOrEmpty(item.NonDestructiveTip) ? item.Description : item.NonDestructiveTip;
                _confirmOverlay.Visibility = Visibility.Visible;
                return;
            }
            DispatchExecute(item, null, false);
        }

        private void ConfirmPendingDestructive()
        {
            var item = _pendingConfirmItem;
            _pendingConfirmItem = null;
            _confirmOverlay.Visibility = Visibility.Collapsed;
            if (item != null) DispatchExecute(item, null, true);
        }

        private void SubmitPendingInput()
        {
            var item = _pendingInputItem;
            string val = (_inputField.Text ?? "").Trim();
            if (string.IsNullOrEmpty(val)) { ShowBanner("Please enter a non-empty value.", true); return; }
            _pendingInputItem = null;
            _inputOverlay.Visibility = Visibility.Collapsed;
            if (item != null) DispatchExecute(item, val, true);
        }

        private void DispatchSelectTarget(PaletteItem item)
        {
            _inFlight = true;
            ThreadPool.QueueUserWorkItem(_ =>
            {
                try
                {
                    var body = new Dictionary<string, object> { { "kind", item.Kind } };
                    if (item.Target != null)
                    {
                        if (item.Target.ContainsKey("documentId")) body["documentId"] = item.Target["documentId"];
                        if (item.Target.ContainsKey("layerId")) body["layerId"] = item.Target["layerId"];
                    }
                    var resp = BridgeJson("POST", "/select-target", body, 8000);
                    var inner = resp != null && resp.ContainsKey("response") ? resp["response"] as Dictionary<string, object> : resp;
                    bool ok = inner != null && Equals(inner["ok"], true);
                    string err = inner != null ? GetStr(inner, "error") : "Could not select target.";
                    Dispatcher.BeginInvoke(new Action(() => { _inFlight = false; if (ok) DismissToPhotoshop(); else ShowBanner(err, true); }));
                }
                catch (Exception ex) { Dispatcher.BeginInvoke(new Action(() => { _inFlight = false; ShowBanner(ex.Message, true); })); }
            });
        }

        private void DispatchExecute(PaletteItem item, string inputValue, bool skipConfirm)
        {
            _inFlight = true;
            string opId = Guid.NewGuid().ToString("N");
            ThreadPool.QueueUserWorkItem(_ =>
            {
                try
                {
                    var body = new Dictionary<string, object> { { "commandId", item.Id }, { "operationId", opId }, { "skipConfirmation", skipConfirm } };
                    if (inputValue != null) body["inputValue"] = inputValue;
                    if (item.TypedArgs != null) body["typedArgs"] = item.TypedArgs;
                    if (item.Target != null) body["target"] = item.Target;
                    var resp = BridgeJson("POST", "/execute", body, 16000);
                    var inner = resp != null && resp.ContainsKey("response") ? resp["response"] as Dictionary<string, object> : resp;
                    bool ok = inner != null && Equals(inner["ok"], true);
                    string err = inner != null ? GetStr(inner, "error") : "Command failed.";
                    Dispatcher.BeginInvoke(new Action(() =>
                    {
                        _inFlight = false;
                        if (ok) { ClearPinnedTarget(); DismissToPhotoshop(); }
                        else ShowBanner(string.IsNullOrEmpty(err) ? "Command failed (query preserved)." : err, true);
                    }));
                }
                catch (Exception ex) { Dispatcher.BeginInvoke(new Action(() => { _inFlight = false; ShowBanner(ex.Message, true); })); }
            });
        }

        private Dictionary<string, object> BridgeJson(string method, string path, Dictionary<string, object> body, int timeoutMs)
        {
            var req = (HttpWebRequest)WebRequest.Create(_baseUrl + path);
            req.Method = method;
            req.Proxy = null;
            req.Timeout = timeoutMs;
            req.ReadWriteTimeout = timeoutMs;
            req.Headers["x-zau-token"] = _token;
            if (body != null)
            {
                byte[] data = Encoding.UTF8.GetBytes(ThreadJson.Serialize(body));
                req.ContentType = "application/json; charset=utf-8";
                req.ContentLength = data.Length;
                using (var s = req.GetRequestStream()) s.Write(data, 0, data.Length);
            }
            using (var resp = (HttpWebResponse)req.GetResponse())
            using (var r = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                return ThreadJson.Deserialize<Dictionary<string, object>>(r.ReadToEnd());
        }

        public static string NormalizeSearchText(string input)
        {
            if (string.IsNullOrEmpty(input)) return "";
            var sb = new StringBuilder(input.Length);
            foreach (char ch in input.Trim())
            {
                if (ch == '\u064A' || ch == '\u0649') sb.Append('\u06CC');
                else if (ch == '\u0643') sb.Append('\u06A9');
                else if (ch == '\u200C' || ch == '\u200B') sb.Append(' ');
                else if (ch >= '\u06F0' && ch <= '\u06F9') sb.Append((char)('0' + (ch - '\u06F0')));
                else if (ch >= '\u0660' && ch <= '\u0669') sb.Append((char)('0' + (ch - '\u0660')));
                else sb.Append(char.ToLowerInvariant(ch));
            }
            return Regex.Replace(sb.ToString(), @"\s+", " ").Trim();
        }

        private Button MakeNavButton(string text, string tip)
        {
            var btn = new Button
            {
                Content = text, ToolTip = tip,
                BorderThickness = new Thickness(1),
                Padding = new Thickness(8, 3, 8, 3),
                Margin = new Thickness(0, 0, 5, 0),
                Height = 26,
                FontFamily = new FontFamily("Segoe UI"),
                FontSize = 11.5,
                Cursor = Cursors.Hand
            };
            AutomationProperties.SetName(btn, tip);
            _navButtons.Add(btn);
            return btn;
        }

        private static SolidColorBrush BrushHex(string hex)
        {
            SolidColorBrush cached;
            if (_brushCache.TryGetValue(hex, out cached)) return cached;
            var b = new SolidColorBrush((Color)ColorConverter.ConvertFromString(hex));
            b.Freeze();
            if (_brushCache.Count < 256) _brushCache[hex] = b;
            return b;
        }

        private static string GetStr(Dictionary<string, object> d, string key) { object v; return (d != null && d.TryGetValue(key, out v) && v != null) ? Convert.ToString(v) : ""; }
        private static bool GetBool(Dictionary<string, object> d, string key) { object v; return (d != null && d.TryGetValue(key, out v) && v is bool) && (bool)v; }
        private static void AppendArray(StringBuilder sb, Dictionary<string, object> d, string key)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v is ArrayList)
                foreach (object item in (ArrayList)v) if (item != null) sb.Append(' ').Append(Convert.ToString(item));
        }
    }

    public static class Program
    {
        public static string MUTEX_NAME   = @"Local\VAYRO_QuietTrigger_ResidentMutex_v3";
        public static string EVENT_SHOW   = @"Local\VAYRO_QuietTrigger_ResidentShow_v3";
        public static string EVENT_STUDIO = @"Local\VAYRO_QuietTrigger_ResidentStudio_v3";
        public static string EVENT_EXIT   = @"Local\VAYRO_QuietTrigger_ResidentExit_v3";

        private static Dictionary<string, object> CaptureProcessTelemetry()
        {
            var p = Process.GetCurrentProcess();
            p.Refresh();
            return new Dictionary<string, object>
            {
                { "workingSetMB", Math.Round(p.WorkingSet64 / (1024.0 * 1024.0), 2) },
                { "privateBytesMB", Math.Round(p.PrivateMemorySize64 / (1024.0 * 1024.0), 2) },
                { "managedHeapMB", Math.Round(GC.GetTotalMemory(false) / (1024.0 * 1024.0), 2) },
                { "gcGen0", GC.CollectionCount(0) }, { "gcGen1", GC.CollectionCount(1) }, { "gcGen2", GC.CollectionCount(2) },
                { "handles", p.HandleCount }, { "threads", p.Threads.Count },
                { "gdiObjects", NativeWin32.GetGuiResources(p.Handle, NativeWin32.GR_GDIOBJECTS) },
                { "userObjects", NativeWin32.GetGuiResources(p.Handle, NativeWin32.GR_USEROBJECTS) },
                { "cpuTotalMs", Math.Round(p.TotalProcessorTime.TotalMilliseconds, 2) }
            };
        }

        [STAThread]
        public static int Main(string[] args)
        {
            long procStartTicks = Stopwatch.GetTimestamp();
            double freq = Stopwatch.Frequency;

            string benchmarkOut = null, captureStatesDir = null, devProfileDir = null, ipcPrefix = null;
            int warmRuns = 500;
            bool coldSingle = false, trayResident = false, openStudio = false;
            long launchTicks = 0;

            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--benchmark-out" && i + 1 < args.Length) benchmarkOut = args[++i];
                else if (args[i] == "--capture-rc5-states" && i + 1 < args.Length) captureStatesDir = args[++i];
                else if (args[i] == "--dev-profile" && i + 1 < args.Length) devProfileDir = args[++i];
                else if (args[i] == "--ipc-prefix" && i + 1 < args.Length) ipcPrefix = args[++i];
                else if (args[i] == "--warm-runs" && i + 1 < args.Length) int.TryParse(args[++i], out warmRuns);
                else if (args[i] == "--cold-single") coldSingle = true;
                else if (args[i] == "--tray-resident") trayResident = true;
                else if (args[i] == "--open-studio") openStudio = true;
                else if (args[i] == "--hotkey-ticks" && i + 1 < args.Length) long.TryParse(args[++i], out launchTicks);
            }

            if (!string.IsNullOrEmpty(ipcPrefix))
            {
                MUTEX_NAME = ipcPrefix + "ResidentMutex_v3";
                EVENT_SHOW = ipcPrefix + "ResidentShow_v3";
                EVENT_STUDIO = ipcPrefix + "ResidentStudio_v3";
                EVENT_EXIT = ipcPrefix + "ResidentExit_v3";
            }

            string localApp = Environment.GetEnvironmentVariable("LOCALAPPDATA") ?? IOPath.GetTempPath();
            string sessionPath = !string.IsNullOrEmpty(devProfileDir)
                ? IOPath.Combine(devProfileDir, "bridge-session.json")
                : IOPath.Combine(localApp, "VAYRO", "Quiet Trigger", "bridge-session.json");
            string baseUrl = "http://127.0.0.1:47821", token = "";
            var serializer = new JavaScriptSerializer { MaxJsonLength = 8 * 1024 * 1024 };
            if (File.Exists(sessionPath))
            {
                try
                {
                    var s = serializer.Deserialize<Dictionary<string, object>>(File.ReadAllText(sessionPath, Encoding.UTF8));
                    if (s != null && s.ContainsKey("host") && s.ContainsKey("port") && s.ContainsKey("token"))
                    { baseUrl = "http://" + s["host"] + ":" + s["port"]; token = Convert.ToString(s["token"]); }
                }
                catch { }
            }

            if (trayResident)
            {
                bool createdNew;
                using (var mutex = ResidentAclHelper.CreateCurrentUserMutex(MUTEX_NAME, out createdNew))
                {
                    if (!createdNew) return 0;
                    var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
                    var win = new ResidentPaletteWindow(baseUrl, token);
                    win.RefreshCatalogAsync();
                    var evShow = ResidentAclHelper.CreateCurrentUserEvent(EVENT_SHOW, EventResetMode.AutoReset);
                    var evStudio = ResidentAclHelper.CreateCurrentUserEvent(EVENT_STUDIO, EventResetMode.AutoReset);
                    var evExit = ResidentAclHelper.CreateCurrentUserEvent(EVENT_EXIT, EventResetMode.ManualReset);
                    var handles = new WaitHandle[] { evShow, evStudio, evExit };
                    var listener = new Thread(() =>
                    {
                        while (true)
                        {
                            int idx = WaitHandle.WaitAny(handles);
                            if (idx == 0) win.Dispatcher.BeginInvoke(new Action(() => win.Summon("", false)));
                            else if (idx == 1) win.Dispatcher.BeginInvoke(new Action(() => win.Summon("", true)));
                            else { win.Dispatcher.BeginInvoke(new Action(() => { win.Close(); app.Shutdown(0); })); break; }
                        }
                    }) { IsBackground = true };
                    listener.Start();
                    app.Run();
                    try { mutex.ReleaseMutex(); } catch { }
                    return 0;
                }
            }

            var normalApp = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
            var mainWin = new ResidentPaletteWindow(baseUrl, token);
            long afterInitTicks = Stopwatch.GetTimestamp();
            double initMs = Math.Round(((afterInitTicks - (launchTicks > 0 ? launchTicks : procStartTicks)) * 1000.0) / freq, 2);

            if (!string.IsNullOrEmpty(captureStatesDir))
            {
                mainWin.CaptureRc5ShowcaseStates(captureStatesDir);
                mainWin.Close();
                normalApp.Shutdown(0);
                return 0;
            }

            if (!string.IsNullOrEmpty(benchmarkOut))
            {
                mainWin.RefreshCatalogAsync();
                Thread.Sleep(150);
                DoEvents(normalApp);
                var warmReadyList = new List<double>(warmRuns);
                var warmCharList = new List<double>(warmRuns);
                int focusedCount = 0, charOkCount = 0, failed = 0;
                int runs = coldSingle ? 1 : warmRuns;

                if (!coldSingle) { mainWin.Summon("blur", false); DoEvents(normalApp); mainWin.Hide(); DoEvents(normalApp); }
                for (int r = 0; r < runs; r++)
                {
                    long t0 = (coldSingle && launchTicks > 0) ? launchTicks : Stopwatch.GetTimestamp();
                    try
                    {
                        mainWin.Summon("blur", false);
                        DoEvents(normalApp);
                        long tReady = Stopwatch.GetTimestamp();
                        if (mainWin.IsSearchFocused) focusedCount++;
                        bool accepted = mainWin.VerifyCharacterAcceptance();
                        if (accepted) charOkCount++;
                        long tChar = Stopwatch.GetTimestamp();
                        warmReadyList.Add(Math.Round(((tReady - t0) * 1000.0) / freq, 3));
                        warmCharList.Add(Math.Round(((tChar - t0) * 1000.0) / freq, 3));
                        mainWin.Hide();
                        DoEvents(normalApp);
                    }
                    catch { failed++; }
                }

                var telemetry = CaptureProcessTelemetry();
                var payload = new Dictionary<string, object>
                {
                    { "path", "resident-csharp-wpf-rc5-compact-ui" },
                    { "coldSingle", coldSingle }, { "initMs", initMs }, { "runs", runs },
                    { "failedSummons", failed }, { "focusedCount", focusedCount },
                    { "charAcceptedCount", charOkCount }, { "droppedFirstChars", runs - charOkCount },
                    { "inputReadySamplesMs", warmReadyList }, { "firstCharSamplesMs", warmCharList },
                    { "workingSetMB", telemetry["workingSetMB"] }, { "privateBytesMB", telemetry["privateBytesMB"] },
                    { "telemetry", telemetry }
                };
                string outDir = IOPath.GetDirectoryName(benchmarkOut);
                if (!string.IsNullOrEmpty(outDir) && !Directory.Exists(outDir)) Directory.CreateDirectory(outDir);
                File.WriteAllText(benchmarkOut, serializer.Serialize(payload), new UTF8Encoding(false));
                mainWin.Close();
                normalApp.Shutdown(0);
                return 0;
            }

            mainWin.Summon("", openStudio);
            normalApp.Run(mainWin);
            return 0;
        }

        private static void DoEvents(Application app)
        {
            var frame = new DispatcherFrame();
            Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.Render,
                new DispatcherOperationCallback(f => { ((DispatcherFrame)f).Continue = false; return null; }), frame);
            Dispatcher.PushFrame(frame);
        }
    }
}
