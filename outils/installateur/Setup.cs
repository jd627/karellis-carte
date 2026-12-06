// Installateur Windows de la Carte Karellis (par utilisateur, sans droits d'administrateur).
// Contient l'application, node.exe et le lanceur (ressource app.zip). Les données (photo en tuiles, relief) viennent du fichier
// CarteKarellis-donnees.zip posé à côté de l'installateur.
// Mode sans fenêtre : Setup.exe /silencieux [/dossier=C:\...] [/donnees=C:\...\CarteKarellis-donnees.zip] [/sansraccourci]
// Compilation : voir construire.py.
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

static class Setup
{
    const string NOM = "Carte Karellis";
    const string CLE = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\CarteKarellis";
    const string ARCHIVE = "CarteKarellis-donnees.zip";

    class Options { public string Dossier, Donnees; public bool Bureau = true, Lancer = true; }

    static string DonneesVoisines()
    {
        string f = Path.Combine(Path.GetDirectoryName(Application.ExecutablePath), ARCHIVE);
        return File.Exists(f) ? f : null;
    }

    // Extrait une archive ; « garder » : fichiers à ne pas écraser s'ils existent (le projet de l'utilisateur)
    static void Extraire(ZipArchive zip, string cible, Action<int> progres, string garder)
    {
        string racine = Path.GetFullPath(cible) + Path.DirectorySeparatorChar;
        int n = 0, total = zip.Entries.Count, avant = -1;
        foreach (var e in zip.Entries)
        {
            n++;
            if (e.FullName.EndsWith("/")) continue;
            string f = Path.GetFullPath(Path.Combine(cible, e.FullName.Replace('/', Path.DirectorySeparatorChar)));
            if (!f.StartsWith(racine, StringComparison.OrdinalIgnoreCase)) continue;
            if (garder != null && e.FullName == garder && File.Exists(f)) continue;
            Directory.CreateDirectory(Path.GetDirectoryName(f));
            e.ExtractToFile(f, true);
            int p = (int)(100L * n / total);
            if (p != avant) { avant = p; progres(p); }
        }
    }

    static void Raccourci(string lnk, string cible, string dossier)
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic r = shell.CreateShortcut(lnk);
        r.TargetPath = cible; r.WorkingDirectory = dossier; r.Description = "Carte des Karellis : mesures, relief 3D, terrassement"; r.IconLocation = cible + ",0";
        r.Save();
    }

    static void Installer(Options o, Action<string, int> etat)
    {
        string exe = Path.Combine(o.Dossier, "CarteKarellis.exe");
        // arrêt d'une version en cours d'exécution dans ce dossier
        foreach (var nom in new[] { "CarteKarellis", "node" })
            foreach (var p in Process.GetProcessesByName(nom))
            {
                try { if (p.MainModule.FileName.StartsWith(o.Dossier, StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(3000); } } catch { }
            }
        Directory.CreateDirectory(o.Dossier);
        string app = Path.Combine(o.Dossier, "app");
        if (Directory.Exists(app)) Directory.Delete(app, true);
        etat("Installation du programme…", 0);
        using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("app.zip"))
        using (var zip = new ZipArchive(s, ZipArchiveMode.Read))
            Extraire(zip, o.Dossier, delegate (int p) { etat("Installation du programme…", p / 5); }, null);
        if (o.Donnees != null)
        {
            using (var zip = ZipFile.OpenRead(o.Donnees))
                Extraire(zip, Path.Combine(o.Dossier, "donnees"), delegate (int p) { etat("Copie des données de la carte (photo, relief)…", 20 + p * 4 / 5); }, "projet.json");
        }
        etat("Création des raccourcis…", 100);
        Raccourci(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), NOM + ".lnk"), exe, o.Dossier);
        if (o.Bureau) Raccourci(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), NOM + ".lnk"), exe, o.Dossier);
        using (var k = Registry.CurrentUser.CreateSubKey(CLE))
        {
            k.SetValue("DisplayName", NOM); k.SetValue("DisplayIcon", exe); k.SetValue("Publisher", "SACMAC");
            k.SetValue("InstallLocation", o.Dossier); k.SetValue("UninstallString", "\"" + exe + "\" /desinstaller");
            k.SetValue("QuietUninstallString", "\"" + exe + "\" /desinstaller /silencieux");
            k.SetValue("NoModify", 1, RegistryValueKind.DWord); k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }
    }

    [STAThread]
    static int Main(string[] args)
    {
        var o = new Options();
        o.Dossier = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "CarteKarellis");
        o.Donnees = DonneesVoisines();
        bool silencieux = false;
        foreach (var a in args)
        {
            string m = a.ToLowerInvariant();
            if (m == "/silencieux") silencieux = true;
            else if (m == "/sansraccourci") o.Bureau = false;
            else if (m.StartsWith("/dossier=")) o.Dossier = a.Substring(9).Trim('"');
            else if (m.StartsWith("/donnees=")) o.Donnees = a.Substring(9).Trim('"');
        }
        if (silencieux)
        {
            try { Installer(o, delegate { }); return File.Exists(Path.Combine(o.Dossier, "donnees", "mnt.json")) ? 0 : 3; }
            catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
        }

        Application.EnableVisualStyles();
        var f = new Form();
        f.Text = "Installation de la " + NOM; f.ClientSize = new Size(560, 330); f.FormBorderStyle = FormBorderStyle.FixedDialog; f.MaximizeBox = false;
        f.StartPosition = FormStartPosition.CenterScreen; f.Font = new Font("Segoe UI", 9.5f); f.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        var titre = new Label(); titre.Text = NOM; titre.Font = new Font("Segoe UI", 15f, FontStyle.Bold); titre.SetBounds(20, 14, 520, 32);
        var intro = new Label(); intro.Text = "Carte de la station : coordonnées et altitudes, mesures, relief 3D, terrassement.\nL'installation se fait pour votre compte Windows, sans droits d'administrateur."; intro.SetBounds(20, 50, 520, 40);
        var l1 = new Label(); l1.Text = "Dossier d'installation"; l1.SetBounds(20, 100, 520, 18);
        var dossier = new TextBox(); dossier.Text = o.Dossier; dossier.SetBounds(20, 120, 420, 24);
        var b1 = new Button(); b1.Text = "Parcourir…"; b1.SetBounds(448, 118, 92, 27);
        var l2 = new Label(); l2.Text = "Données de la carte (" + ARCHIVE + ")"; l2.SetBounds(20, 156, 520, 18);
        var donnees = new TextBox(); donnees.Text = o.Donnees ?? ""; donnees.SetBounds(20, 176, 420, 24);
        var b2 = new Button(); b2.Text = "Parcourir…"; b2.SetBounds(448, 174, 92, 27);
        var bureau = new CheckBox(); bureau.Text = "Créer un raccourci sur le bureau"; bureau.Checked = true; bureau.SetBounds(20, 212, 300, 22);
        var lancer = new CheckBox(); lancer.Text = "Lancer la carte à la fin"; lancer.Checked = true; lancer.SetBounds(20, 234, 300, 22);
        var barre = new ProgressBar(); barre.SetBounds(20, 264, 520, 14);
        var etat = new Label(); etat.SetBounds(20, 284, 380, 36);
        var ok = new Button(); ok.Text = "Installer"; ok.SetBounds(448, 288, 92, 30);
        f.Controls.AddRange(new Control[] { titre, intro, l1, dossier, b1, l2, donnees, b2, bureau, lancer, barre, etat, ok });
        f.AcceptButton = ok;
        b1.Click += delegate { using (var d = new FolderBrowserDialog()) { d.SelectedPath = dossier.Text; if (d.ShowDialog() == DialogResult.OK) dossier.Text = Path.Combine(d.SelectedPath, "CarteKarellis"); } };
        b2.Click += delegate { using (var d = new OpenFileDialog()) { d.Filter = "Données de la carte (*.zip)|*.zip"; if (d.ShowDialog() == DialogResult.OK) donnees.Text = d.FileName; } };

        bool fini = false;
        ok.Click += delegate
        {
            if (fini) { f.Close(); return; }
            o.Dossier = dossier.Text.Trim(); o.Donnees = donnees.Text.Trim() == "" ? null : donnees.Text.Trim(); o.Bureau = bureau.Checked; o.Lancer = lancer.Checked;
            if (o.Dossier == "") return;
            if (o.Donnees != null && !File.Exists(o.Donnees)) { MessageBox.Show("Fichier de données introuvable :\n" + o.Donnees, NOM, MessageBoxButtons.OK, MessageBoxIcon.Warning); return; }
            if (o.Donnees == null && !File.Exists(Path.Combine(o.Dossier, "donnees", "mnt.json")) &&
                MessageBox.Show("Aucun fichier de données n'est indiqué et ce dossier n'en contient pas encore : la carte ne pourra pas démarrer.\n\nInstaller quand même le programme ?", NOM, MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;
            foreach (Control c in f.Controls) if (c is TextBox || c is Button || c is CheckBox) c.Enabled = false;
            var w = new BackgroundWorker(); w.WorkerReportsProgress = true;
            w.DoWork += delegate { Installer(o, delegate (string t, int p) { w.ReportProgress(p, t); }); };
            w.ProgressChanged += delegate (object s, ProgressChangedEventArgs e) { barre.Value = Math.Min(100, e.ProgressPercentage); etat.Text = (string)e.UserState; };
            w.RunWorkerCompleted += delegate (object s, RunWorkerCompletedEventArgs e)
            {
                ok.Enabled = true; fini = true; ok.Text = "Fermer";
                if (e.Error != null) { etat.Text = "Échec : " + e.Error.Message; return; }
                bool pret = File.Exists(Path.Combine(o.Dossier, "donnees", "mnt.json"));
                etat.Text = pret ? "Installation terminée." : "Programme installé, mais sans les données : relancez l'installateur avec " + ARCHIVE + ".";
                if (pret && o.Lancer) { try { Process.Start(Path.Combine(o.Dossier, "CarteKarellis.exe")); } catch { } }
            };
            w.RunWorkerAsync();
        };
        Application.Run(f);
        return 0;
    }
}
