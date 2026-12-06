// Incruste une ortho ECW plus récente (zone partielle) dans la pyramide de tuiles existante.
// Même grille que EcwTiler : tuiles 256x256, origine en haut à gauche de l'ortho de base, zoom max = pleine résolution.
// Compilation : csc /platform:x86 /r:System.Drawing.dll EcwPatch.cs   (à exécuter à côté des NCSEcw*.dll d'IrfanView)
// Usage : EcwPatch.exe <zone.ecw> <largeur> <hauteur> <decalageX_px> <decalageY_px> <dossier_tuiles> <zoomMax> [apercu.jpg]
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

class EcwPatch
{
    const CallingConvention CC = CallingConvention.Cdecl;
    [DllImport("NCSEcw.dll", CallingConvention = CC)] static extern void NCSecwInit();
    [DllImport("NCSEcw.dll", CallingConvention = CC, CharSet = CharSet.Ansi)]
    static extern int NCScbmOpenFileView(string path, out IntPtr view, IntPtr cb);
    [DllImport("NCSEcw.dll", CallingConvention = CC)]
    static extern int NCScbmSetFileView(IntPtr view, uint nBands, uint[] bands, uint tlx, uint tly, uint brx, uint bry, uint sizeX, uint sizeY);
    [DllImport("NCSEcw.dll", CallingConvention = CC)]
    static extern int NCScbmReadViewLineBGR(IntPtr view, byte[] line);
    [DllImport("NCSEcw.dll", CallingConvention = CC)]
    static extern int NCScbmCloseFileView(IntPtr view);

    const int T = 256;

    static int Main(string[] a)
    {
        string ecw = a[0];
        int W = int.Parse(a[1]), H = int.Parse(a[2]), dx = int.Parse(a[3]), dy = int.Parse(a[4]);
        string tuiles = a[5];
        int Z = int.Parse(a[6]);

        NCSecwInit();
        IntPtr view;
        if (NCScbmOpenFileView(ecw, out view, IntPtr.Zero) != 0) { Console.WriteLine("Ouverture impossible"); return 1; }
        uint[] bands = { 0, 1, 2 };
        if (NCScbmSetFileView(view, 3, bands, 0, 0, (uint)(W - 1), (uint)(H - 1), (uint)W, (uint)H) != 0) { Console.WriteLine("SetFileView"); return 2; }

        var zone = new Bitmap(W, H, PixelFormat.Format24bppRgb);
        var bd = zone.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.WriteOnly, PixelFormat.Format24bppRgb);
        byte[] line = new byte[W * 3 + 16];
        long blancs = 0;
        for (int y = 0; y < H; y++)
        {
            if (NCScbmReadViewLineBGR(view, line) != 0) { Console.WriteLine("Lecture échouée ligne " + y); return 3; }
            for (int x = 0; x < W * 3; x += 3) if (line[x] > 252 && line[x + 1] > 252 && line[x + 2] > 252) blancs++;
            Marshal.Copy(line, 0, IntPtr.Add(bd.Scan0, y * bd.Stride), W * 3);
        }
        zone.UnlockBits(bd);
        NCScbmCloseFileView(view);
        Console.WriteLine("Zone lue : " + W + "x" + H + ", pixels blancs : " + (100.0 * blancs / ((long)W * H)).ToString("0.00") + " %");

        ImageCodecInfo jpeg = null;
        foreach (var c in ImageCodecInfo.GetImageEncoders()) if (c.MimeType == "image/jpeg") jpeg = c;
        var ep = new EncoderParameters(1);
        ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 88L);

        if (a.Length > 7)
            using (var ap = new Bitmap(zone, new Size(W / 5, H / 5))) ap.Save(a[7], jpeg, ep);

        var attr = new ImageAttributes();
        attr.SetWrapMode(WrapMode.TileFlipXY);          // pas de liseré aux bords lors du rééchantillonnage
        int total = 0;
        for (int z = 0; z <= Z; z++)
        {
            double s = Math.Pow(2, Z - z);
            double x0 = dx / s, y0 = dy / s, w = W / s, h = H / s;
            int c0 = (int)Math.Floor(x0 / T), c1 = (int)Math.Floor((x0 + w - 1e-9) / T);
            int r0 = (int)Math.Floor(y0 / T), r1 = (int)Math.Floor((y0 + h - 1e-9) / T);
            for (int c = c0; c <= c1; c++) for (int r = r0; r <= r1; r++)
            {
                string f = Path.Combine(tuiles, z.ToString(), c.ToString(), r + ".jpg");
                using (var bmp = new Bitmap(T, T, PixelFormat.Format24bppRgb))
                {
                    using (var g = Graphics.FromImage(bmp))
                    {
                        g.Clear(Color.White);
                        if (File.Exists(f))
                            using (var fs = new FileStream(f, FileMode.Open, FileAccess.Read))
                            using (var anc = Image.FromStream(fs)) g.DrawImage(anc, 0, 0, T, T);
                        g.InterpolationMode = s == 1 ? InterpolationMode.NearestNeighbor : InterpolationMode.HighQualityBicubic;
                        g.PixelOffsetMode = PixelOffsetMode.Half;
                        // partie de la zone qui tombe dans cette tuile (en pixels de la zone), pour ne pas rééchantillonner toute l'image
                        double tx0 = Math.Max(x0, c * T), ty0 = Math.Max(y0, r * T), tx1 = Math.Min(x0 + w, (c + 1) * T), ty1 = Math.Min(y0 + h, (r + 1) * T);
                        var dst = new RectangleF((float)(tx0 - c * T), (float)(ty0 - r * T), (float)(tx1 - tx0), (float)(ty1 - ty0));
                        float sx = (float)((tx0 - x0) * s), sy = (float)((ty0 - y0) * s), sw = (float)((tx1 - tx0) * s), sh = (float)((ty1 - ty0) * s);
                        var pts = new[] { new PointF(dst.Left, dst.Top), new PointF(dst.Right, dst.Top), new PointF(dst.Left, dst.Bottom) };
                        g.SetClip(dst);
                        g.DrawImage(zone, pts, new RectangleF(sx, sy, sw, sh), GraphicsUnit.Pixel, attr);
                    }
                    Directory.CreateDirectory(Path.GetDirectoryName(f));
                    bmp.Save(f, jpeg, ep);
                    total++;
                }
            }
            Console.WriteLine("Zoom " + z + " : colonnes " + c0 + "-" + c1 + ", lignes " + r0 + "-" + r1);
        }
        Console.WriteLine("FINI : " + total + " tuiles mises à jour");
        return 0;
    }
}
