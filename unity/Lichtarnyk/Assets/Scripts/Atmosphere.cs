using System.Linq;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.Rendering;
using UnityEngine.Rendering.HighDefinition;

/// <summary>Вогні, дощ, місяць, море, а також перемикачі графіки й підказки на екрані.</summary>
public class Atmosphere : MonoBehaviour
{
    public Transform cam, rain, moon;
    public Light moonLight;
    public Light[] fires;
    public Renderer sea;
    public Volume volume;
    public HDAdditionalLightData[] tracedLights;

    float[] power; float hint = 14, fps = 60, note; string noteText = ""; bool rays; GUIStyle style;
    Exposure exposure; GlobalIllumination gi; ScreenSpaceReflection ssr; MaterialPropertyBlock block;

    void Start()
    {
        power = fires.Select(f => f.intensity).ToArray(); block = new MaterialPropertyBlock();
        var p = volume.profile; // копія: файл профілю не змінюється
        p.TryGet(out exposure); p.TryGet(out gi); p.TryGet(out ssr);
        exposure.compensation.value = PlayerPrefs.GetFloat("bright", exposure.compensation.value);
        SetRays(SystemInfo.supportsRayTracing && PlayerPrefs.GetInt("rays", 1) == 1);
        if (!SystemInfo.supportsRayTracing) Say("Апаратне трасування недоступне: працюють звичайні тіні й відображення", 8);
    }

    void SetRays(bool on)
    {
        rays = on; var mode = on ? RayCastingMode.RayTracing : RayCastingMode.RayMarching;
        gi.tracing.value = mode; ssr.tracing.value = mode;
        foreach (var l in tracedLights) { l.useScreenSpaceShadows = on; l.useRayTracedShadows = on; }
    }

    void Say(string s, float t = 2.5f) { noteText = s; note = t; }

    void Update()
    {
        var kb = Keyboard.current; float dt = Time.unscaledDeltaTime; hint -= dt; note -= dt; fps = Mathf.Lerp(fps, 1 / Mathf.Max(dt, .0001f), .05f);
        if (kb != null)
        {
            if (kb.tKey.wasPressedThisFrame && SystemInfo.supportsRayTracing) { SetRays(!rays); PlayerPrefs.SetInt("rays", rays ? 1 : 0); Say(rays ? "Трасування променів: увімкнено" : "Трасування променів: вимкнено"); }
            float b = (kb.equalsKey.wasPressedThisFrame || kb.numpadPlusKey.wasPressedThisFrame ? .25f : 0) - (kb.minusKey.wasPressedThisFrame || kb.numpadMinusKey.wasPressedThisFrame ? .25f : 0);
            if (b != 0) { exposure.compensation.value += b; PlayerPrefs.SetFloat("bright", exposure.compensation.value); Say($"Яскравість: {exposure.compensation.value:+0.00;-0.00;0}"); }
            if (kb.hKey.wasPressedThisFrame) hint = hint > 0 ? 0 : 14;
        }

        float t = Time.time; Vector3 eye = cam.position; int shadows = 0;
        for (int i = 0; i < fires.Length; i++) fires[i].intensity = power[i] * (.86f + .1f * Mathf.Sin(t * 9.1f + i * 7) + .07f * Mathf.Sin(t * 17.3f + i * 3));
        // Тіні від вогню лише для трьох найближчих жаровень
        foreach (var f in fires.OrderBy(f => (f.transform.position - eye).sqrMagnitude)) { bool on = shadows++ < 3; if ((f.shadows != LightShadows.None) != on) f.shadows = on ? LightShadows.Soft : LightShadows.None; }

        rain.position = eye + Vector3.up * 14;
        moon.position = eye - moonLight.transform.forward * 900; moon.rotation = Quaternion.LookRotation(-moonLight.transform.forward);
        sea.GetPropertyBlock(block); block.SetVector("_BaseColorMap_ST", new Vector4(60, 60, t * .011f, t * .017f)); sea.SetPropertyBlock(block);
    }

    void OnGUI()
    {
        style ??= new GUIStyle(GUI.skin.label) { alignment = TextAnchor.UpperCenter, wordWrap = true };
        float k = Screen.height / 1080f; style.fontSize = Mathf.RoundToInt(24 * k);
        if (hint > 0) Text(new Rect(0, Screen.height - 150 * k, Screen.width, 140 * k), "WASD — рух   Shift — біг   Пробіл — стрибок   Q — ривок   ЛКМ — іскра\nT — трасування променів   − / = — яскравість   H — підказка   Esc — курсор", Mathf.Clamp01(hint));
        if (Cursor.lockState != CursorLockMode.Locked) Text(new Rect(0, Screen.height * .45f, Screen.width, 60 * k), "Клацни мишею, щоб почати", 1);
        else GUI.Label(new Rect(Screen.width / 2f - 20 * k, Screen.height / 2f - 16 * k, 40 * k, 40 * k), "·", style);
        if (note > 0) Text(new Rect(0, 60 * k, Screen.width, 60 * k), noteText, Mathf.Clamp01(note));
        if (hint > 0) Text(new Rect(0, 16 * k, Screen.width, 40 * k), $"{fps:0} к/с · {SystemInfo.graphicsDeviceName} · промені {(rays ? "увімкнено" : "вимкнено")}", .7f);
    }

    void Text(Rect r, string s, float a)
    {
        style.normal.textColor = new Color(0, 0, 0, a * .8f); GUI.Label(new Rect(r.x + 2, r.y + 2, r.width, r.height), s, style);
        style.normal.textColor = new Color(.93f, .88f, .78f, a); GUI.Label(r, s, style);
    }
}
