/**
 * Script do PowerShell residente (Core Audio) para controle de volume do sistema e por aplicativo.
 */
export const VOLUME_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f(); int g(); int h(); int i();
  int SetMasterVolumeLevelScalar(float fLevel, Guid ctx);
  int j();
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int k(); int l(); int m(); int n();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid ctx);
  int GetMute(out bool pbMute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid id, int clsCtx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 { int f(); int g(); int GetSessionEnumerator(out IAudioSessionEnumerator e); }
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator { int GetCount(out int c); int GetSession(int i, out IAudioSessionControl2 s); }
[ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 { int a(); int b(); int c(); int d(); int e(); int f(); int g(); int h(); int i(); int j(); int k(); int GetProcessId(out uint pid); }
[ComImport, Guid("87CE5498-68D6-44E5-9215-6F24C2AA2E5D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISimpleAudioVolume { int SetMasterVolume(float l, ref Guid ctx); int GetMasterVolume(out float l); int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid ctx); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int f(); int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ep); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDE { }
[Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceCollection { int GetCount(out int c); int Item(int i, out IMMDevice d); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumeratorAll { int EnumAudioEndpoints(int flow, int mask, out IMMDeviceCollection c); }
public class KobiVol {
  static IMMDevice Dev() { var e = new MMDE() as IMMDeviceEnumerator; IMMDevice d; Marshal.ThrowExceptionForHR(e.GetDefaultAudioEndpoint(0, 1, out d)); return d; }
  static IAudioEndpointVolume V() { object o; var id = typeof(IAudioEndpointVolume).GUID; Marshal.ThrowExceptionForHR(Dev().Activate(ref id, 23, IntPtr.Zero, out o)); return (IAudioEndpointVolume)o; }
  // volume de um app só (ex.: spotify) no mixer do Windows; -1 se o app não está tocando nada
  // a sessão de áudio de outro app só aceita mudar volume numa thread MTA (o PowerShell roda em STA)
  public static int App(string name, int set) { int r = -1; var t = new System.Threading.Thread(() => { try { r = AppMta(name, set); } catch { r = -1; } }); t.SetApartmentState(System.Threading.ApartmentState.MTA); t.Start(); t.Join(); return r; }
  // procura o app em TODOS os aparelhos de som ativos (o Spotify pode estar tocando num fone que não é o padrão do Windows)
  static int AppMta(string name, int set) {
    int res = -1; IMMDeviceCollection col; var all = new MMDE() as IMMDeviceEnumeratorAll;
    if (all != null && all.EnumAudioEndpoints(0, 1, out col) == 0) { int nd; col.GetCount(out nd); for (int k = 0; k < nd; k++) { IMMDevice d; if (col.Item(k, out d) != 0) continue; try { int r = AppOn(d, name, set); if (r >= 0) res = r; } catch { } } }
    if (res < 0) res = AppOn(Dev(), name, set);
    return res;
  }
  static int AppOn(IMMDevice dev, string name, int set) {
    object o; var id = typeof(IAudioSessionManager2).GUID; Marshal.ThrowExceptionForHR(dev.Activate(ref id, 23, IntPtr.Zero, out o));
    IAudioSessionEnumerator en; ((IAudioSessionManager2)o).GetSessionEnumerator(out en); int n; en.GetCount(out n); int res = -1;
    for (int i = 0; i < n; i++) { IAudioSessionControl2 s; en.GetSession(i, out s); uint pid; s.GetProcessId(out pid); if (pid == 0) continue;
      string pn = ""; try { pn = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch { continue; }
      if (!pn.Equals(name, StringComparison.OrdinalIgnoreCase)) continue;
      try { var sv = (ISimpleAudioVolume)s; var g = Guid.Empty;
        if (set >= 0) { sv.SetMasterVolume(Math.Max(0, Math.Min(100, set)) / 100f, ref g); if (set > 0) sv.SetMute(false, ref g); }
        float v; sv.GetMasterVolume(out v); res = (int)Math.Round(v * 100); } catch { } }
    return res;
  }
  public static int Get() { float v; Marshal.ThrowExceptionForHR(V().GetMasterVolumeLevelScalar(out v)); return (int)Math.Round(v * 100); }
  public static void Set(int p) { var a = V(); Marshal.ThrowExceptionForHR(a.SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, p)) / 100f, Guid.Empty)); if (p > 0) a.SetMute(false, Guid.Empty); }
}
"@
[Console]::Out.WriteLine('ready'); [Console]::Out.Flush()
while ($true) {
  $l = [Console]::In.ReadLine(); if ($l -eq $null) { break }
  try { if ($l.StartsWith('app ')) { $p = $l.Split(' '); [Console]::Out.WriteLine([KobiVol]::App($p[1], [int]$p[2])) } else { if ($l.StartsWith('set ')) { [KobiVol]::Set([int]$l.Substring(4)) }; [Console]::Out.WriteLine([KobiVol]::Get()) } } catch { [Console]::Out.WriteLine('-1') }
  [Console]::Out.Flush()
}
`;
