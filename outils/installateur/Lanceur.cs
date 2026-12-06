// Lanceur Windows de la Carte Karellis : démarre le serveur local (node.exe caché), ouvre le navigateur et reste dans la zone
// de notification (Ouvrir / Quitter). Relance le serveur quand il sort avec le code 75 (après une mise à jour).
// « CarteKarellis.exe /desinstaller » retire l'application.
// Compilation : voir construire.py (csc /target:winexe).
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class Lanceur
{
    const string URL = "http://localhost:8140/";
    const string NOM = "Carte Karellis";
    const string CLE = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\CarteKarellis";
    static string dossier = Path.GetDirectoryName(Application.ExecutablePath);
    static Process serveur;
    static volatile bool arret;
    static NotifyIcon icone;

    static bool Repond()
    {
        try
        {
            var r = (HttpWebRequest)WebRequest.Create(URL + "api/version");
            r.Timeout = 1500; r.Proxy = null;
            using (r.GetResponse()) return true;
        }
        catch { return false; }
    }
    static void Ouvrir() { try { Process.Start(URL); } catch { } }

    static void Demarrer()
    {
        var psi = new ProcessStartInfo(Path.Combine(dossier, "node.exe"), "serveur.js");
        psi.WorkingDirectory = Path.Combine(dossier, "app");
        psi.UseShellExecute = false; psi.CreateNoWindow = true;
        psi.RedirectStandardError = true;
        psi.EnvironmentVariables["KARELLIS_DONNEES"] = Path.Combine(dossier, "donnees");
        serveur = Process.Start(psi);
    }

    // Surveille le serveur : relance après une mise à jour, signale un arrêt inattendu
    static void Surveiller()
    {
        while (!arret)
        {
            string erreur = "";
            try { erreur = serveur.StandardError.ReadToEnd(); serveur.WaitForExit(); } catch { }
            if (arret) return;
            if (serveur.ExitCode == 75) { Thread.Sleep(300); Demarrer(); continue; }
            MessageBox.Show("Le serveur de la carte s'est arrêté.\n\n" + (erreur.Length > 600 ? erreur.Substring(erreur.Length - 600) : erreur), NOM, MessageBoxButtons.OK, MessageBoxIcon.Error);
            arret = true; Application.Exit();
        }
    }

    static void Quitter()
    {
        arret = true;
        try { if (serveur != null && !serveur.HasExited) serveur.Kill(); } catch { }
        if (icone != null) icone.Visible = false;
        Application.Exit();
    }

    [STAThread]
    static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        if (args.Length > 0 && args[0].ToLowerInvariant() == "/desinstaller") return Desinstaller(args.Length > 1 && args[1].ToLowerInvariant() == "/silencieux");

        bool premier;
        using (var verrou = new Mutex(true, "CarteKarellis-lanceur", out premier))
        {
            if (!premier || Repond()) { Ouvrir(); return 0; }          // déjà lancée (ou autre copie sur le même port) : on ouvre seulement la carte
            if (!File.Exists(Path.Combine(dossier, "donnees", "mnt.json")))
            {
                MessageBox.Show("Les données de la carte sont absentes de\n" + Path.Combine(dossier, "donnees") + "\n\nRelancez l'installateur avec le fichier CarteKarellis-donnees.zip.", NOM, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return 2;
            }
            try { Demarrer(); }
            catch (Exception e) { MessageBox.Show("Démarrage impossible : " + e.Message, NOM, MessageBoxButtons.OK, MessageBoxIcon.Error); return 1; }
            new Thread(Surveiller) { IsBackground = true }.Start();

            icone = new NotifyIcon();
            icone.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            icone.Text = NOM + " (en service)";
            var menu = new ContextMenuStrip();
            menu.Items.Add("Ouvrir la carte", null, delegate { Ouvrir(); });
            menu.Items.Add("Quitter", null, delegate { Quitter(); });
            icone.ContextMenuStrip = menu;
            icone.DoubleClick += delegate { Ouvrir(); };
            icone.Visible = true;

            new Thread(delegate ()
            {
                for (int i = 0; i < 100 && !arret && !Repond(); i++) Thread.Sleep(200);
                if (!arret) Ouvrir();
            }) { IsBackground = true }.Start();

            Application.Run();
            Quitter();
        }
        return 0;
    }

    // ---------- Désinstallation ----------
    static int Desinstaller(bool silencieux)
    {
        if (!silencieux && MessageBox.Show("Désinstaller la Carte Karellis ?", NOM, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return 1;
        bool donnees = silencieux || MessageBox.Show("Supprimer aussi les données (photo, relief) et vos mesures, notes et dessins ?\n\n« Non » les conserve dans\n" + Path.Combine(dossier, "donnees"),
            NOM, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes;
        // arrêt de l'application en cours (lanceur et serveur de ce dossier)
        int moi = Process.GetCurrentProcess().Id;
        foreach (var nom in new[] { "CarteKarellis", "node" })
            foreach (var p in Process.GetProcessesByName(nom))
            {
                try { if (p.Id != moi && p.MainModule.FileName.StartsWith(dossier, StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(3000); } } catch { }
            }
        foreach (var d in new[] { Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Environment.GetFolderPath(Environment.SpecialFolder.Programs) })
        {
            // seulement nos raccourcis : un raccourci du même nom qui pointe ailleurs (autre copie de l'application) est laissé en place
            try
            {
                string lnk = Path.Combine(d, NOM + ".lnk");
                if (!File.Exists(lnk)) continue;
                dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
                string cible = shell.CreateShortcut(lnk).TargetPath;
                if (cible.StartsWith(dossier, StringComparison.OrdinalIgnoreCase)) File.Delete(lnk);
            }
            catch { }
        }
        try { Registry.CurrentUser.DeleteSubKeyTree(CLE, false); } catch { }
        // le programme ne peut pas s'effacer lui-même : une commande différée s'en charge
        string cmd = donnees
            ? "rmdir /s /q \"" + dossier + "\""
            : "rmdir /s /q \"" + Path.Combine(dossier, "app") + "\" & del /q \"" + Path.Combine(dossier, "node.exe") + "\" \"" + Path.Combine(dossier, "CarteKarellis.exe") + "\"";
        var psi = new ProcessStartInfo("cmd.exe", "/c ping -n 3 127.0.0.1 >nul & " + cmd);
        psi.CreateNoWindow = true; psi.UseShellExecute = false; psi.WorkingDirectory = Path.GetTempPath();
        Process.Start(psi);
        if (!silencieux) MessageBox.Show("La Carte Karellis a été désinstallée.", NOM, MessageBoxButtons.OK, MessageBoxIcon.Information);
        return 0;
    }
}
