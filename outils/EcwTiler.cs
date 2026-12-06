// Découpe un fichier ECW en tuiles JPEG 256x256 (pyramide, origine en haut à gauche).
// S'appuie sur NCSEcw.dll (32 bits) fourni avec le greffon ECW d'IrfanView.
// Compilation : csc /platform:x86 /r:System.Drawing.dll EcwTiler.cs
// Usage : EcwTiler.exe <fichier.ecw> <largeur> <hauteur> <dossier_sortie> [zoomMin]
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

class EcwTiler
{
    const CallingConvention CC = CallingConvention.Cdecl;
    [DllImport("NCSEcw.dll", CallingConvention = CC)] static extern void NCSecwInit();
    [DllImport("NCSEcw.dll", CallingConvention = CC, CharSet = CharSet.Ansi)]
    static extern int NCScbmOpenFileView(string path, out IntPtr view, IntPtr cb);
    [DllImport("NCSEcw.dll", CallingConvention = CC)]
    static extern int NCScbmSetFileView(IntPtr view, uint nBands, uint[] bands,
        uint tlx, uint tly, uint brx, uint bry, uint sizeX, uint sizeY);
    [DllImport("NCSEcw.dll", CallingConvention = CC)]
    static extern int NCScbmReadViewLineBGR(IntPtr view, byte[] line);
    [DllImport("NCSEcw.dll", CallingConvention = CC)]
    static extern int NCScbmCloseFileView(IntPtr view);

    const int T = 256;

    static int Main(string[] a)
    {
        string ecw = a[0];
        int W = int.Parse(a[1]), H = int.Parse(a[2]);
        string outDir = a[3];
        int zMin = a.Length > 4 ? int.Parse(a[4]) : 0;

        int Z = 0;
        while ((T << Z) < Math.Max(W, H)) Z++;
        Console.WriteLine("Zoom max = " + Z);

        NCSecwInit();
        IntPtr view;
        int err = NCScbmOpenFileView(ecw, out view, IntPtr.Zero);
        if (err != 0) { Console.WriteLine("Ouverture impossible, erreur " + err); return 1; }

        ImageCodecInfo jpeg = null;
        foreach (var c in ImageCodecInfo.GetImageEncoders()) if (c.MimeType == "image/jpeg") jpeg = c;
        var ep = new EncoderParameters(1);
        ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 85L);
        uint[] bands = { 0, 1, 2 };

        for (int z = zMin; z <= Z; z++)
        {
            long s = 1L << (Z - z);
            int Wz = (int)((W + s - 1) / s), Hz = (int)((H + s - 1) / s);
            int cols = (Wz + T - 1) / T, rows = (Hz + T - 1) / T;
            byte[] line = new byte[Wz * 3 + 16];
            byte[] strip = new byte[cols * T * 3 * T];
            int stride = cols * T * 3;
            int written = 0;
            for (int r = 0; r < rows; r++)
            {
                int y0 = r * T, y1 = Math.Min(Hz, y0 + T), n = y1 - y0;
                uint ty = (uint)(y0 * s), by = (uint)(Math.Min((long)H, y1 * s) - 1);
                err = NCScbmSetFileView(view, 3, bands, 0, ty, (uint)(W - 1), by, (uint)Wz, (uint)n);
                if (err != 0) { Console.WriteLine("SetFileView erreur " + err + " z=" + z + " r=" + r); return 2; }
                for (int i = 0; i < strip.Length; i++) strip[i] = 255;
                for (int y = 0; y < n; y++)
                {
                    if (NCScbmReadViewLineBGR(view, line) != 0) { Console.WriteLine("Lecture échouée z=" + z + " r=" + r); return 3; }
                    Buffer.BlockCopy(line, 0, strip, y * stride, Wz * 3);
                }
                for (int c = 0; c < cols; c++)
                {
                    bool blank = true;
                    for (int y = 0; y < T && blank; y++)
                    {
                        int o = y * stride + c * T * 3;
                        for (int k = 0; k < T * 3; k++) if (strip[o + k] < 250) { blank = false; break; }
                    }
                    if (blank) continue;
                    using (var bmp = new Bitmap(T, T, PixelFormat.Format24bppRgb))
                    {
                        var bd = bmp.LockBits(new Rectangle(0, 0, T, T), ImageLockMode.WriteOnly, PixelFormat.Format24bppRgb);
                        for (int y = 0; y < T; y++)
                            Marshal.Copy(strip, y * stride + c * T * 3, IntPtr.Add(bd.Scan0, y * bd.Stride), T * 3);
                        bmp.UnlockBits(bd);
                        string dir = Path.Combine(outDir, z.ToString(), c.ToString());
                        Directory.CreateDirectory(dir);
                        bmp.Save(Path.Combine(dir, r + ".jpg"), jpeg, ep);
                        written++;
                    }
                }
                if (r % 10 == 0) Console.WriteLine("z=" + z + " ligne " + r + "/" + rows);
            }
            Console.WriteLine("Zoom " + z + " terminé : " + written + " tuiles");
        }
        NCScbmCloseFileView(view);
        Console.WriteLine("FINI");
        return 0;
    }
}
