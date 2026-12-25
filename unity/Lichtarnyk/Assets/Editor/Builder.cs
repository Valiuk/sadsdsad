using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.HighDefinition;
using Object = UnityEngine.Object;
using RTMode = UnityEngine.Experimental.Rendering.RayTracingMode;

/// <summary>
/// Збирає гру з даних у Assets/Data і Assets/Textures: матеріали, моделі, світло, сцену й налаштування графіки.
/// Запускається сам під час першого відкриття проєкту. Вручну: меню «Ліхтарник → Зібрати сцену заново».
/// </summary>
[InitializeOnLoad]
static class Builder
{
    const string Version = "1", Gen = "Assets/Generated", ScenePath = Gen + "/Island.unity", Stamp = Gen + "/version.txt", PipePath = Gen + "/HDRP.asset";
    static readonly string[] Tex = { "flag", "masonry", "rock", "mud", "grass", "bark", "iron", "cloth", "skin", "bone", "leather", "brass" };
    static readonly float[] Scale = { .31f, .29f, .22f, .36f, .42f, .5f, .8f, .9f, 1.1f, .9f, 1.1f, 1.2f };
    static int waited;

    static Builder() { EditorApplication.update += Tick; }

    static void Tick()
    {
        if (EditorApplication.isCompiling || EditorApplication.isUpdating || EditorApplication.isPlayingOrWillChangePlaymode) return;
        if (File.Exists(ScenePath) && File.Exists(Stamp) && File.ReadAllText(Stamp) == Version)
        {
            EditorApplication.update -= Tick;
            var s = EditorSceneManager.GetActiveScene(); if (string.IsNullOrEmpty(s.path) && !s.isDirty) EditorSceneManager.OpenScene(ScenePath);
            return;
        }
        if (waited == 0) try { Pipeline(); } catch (Exception e) { Fail(e); return; }
        // Дати HDRP запуститися й створити свої загальні налаштування
        SceneView.RepaintAll(); if (++waited < 400 && !(waited > 20 && RenderPipelineManager.currentPipeline is HDRenderPipeline)) return;
        EditorApplication.update -= Tick; Build();
    }

    [MenuItem("Ліхтарник/Зібрати сцену заново")]
    static void Rebuild() { if (EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) { try { Pipeline(); } catch (Exception e) { Fail(e); return; } Build(); } }

    [MenuItem("Ліхтарник/Відкрити сцену")]
    static void Open() { if (EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) EditorSceneManager.OpenScene(ScenePath); }

    static void Fail(Exception e)
    {
        EditorApplication.update -= Tick; EditorUtility.ClearProgressBar(); Debug.LogException(e);
        EditorUtility.DisplayDialog("Ліхтарник", "Сцену не вдалося зібрати. Надішли Claude скриншот червоного тексту з вікна Console.\n\n" + e.Message, "Добре");
    }

    static void Build()
    {
        try
        {
            void Step(string s, float k) => EditorUtility.DisplayProgressBar("Ліхтарник", s, k);
            Step("Текстури", .05f); Textures();
            Step("Моделі й матеріали", .25f); mats.Clear();
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            Scene(k => Step("Острів", k));
            Step("Збереження", .95f); AssetDatabase.SaveAssets(); EditorSceneManager.SaveScene(scene, ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            File.WriteAllText(Stamp, Version); AssetDatabase.Refresh(); EditorUtility.ClearProgressBar();
            Debug.Log($"Ліхтарник: сцену зібрано. Відеокарта: {SystemInfo.graphicsDeviceName}, {SystemInfo.graphicsDeviceType}, трасування променів: {(SystemInfo.supportsRayTracing ? "є" : "немає")}");
            if (Application.platform == RuntimePlatform.WindowsEditor && SystemInfo.graphicsDeviceType != GraphicsDeviceType.Direct3D12)
                EditorUtility.DisplayDialog("Ліхтарник", "Редактор працює без DirectX 12, тому трасування променів вимкнене. Закрий проєкт і відкрий його ще раз.", "Добре");
        }
        catch (Exception e) { Fail(e); }
    }

    // ---------- Графіка ----------
    static void Pipeline()
    {
        Directory.CreateDirectory(Gen); AssetDatabase.Refresh();
        var a = AssetDatabase.LoadAssetAtPath<HDRenderPipelineAsset>(PipePath);
        if (!a) { a = ScriptableObject.CreateInstance<HDRenderPipelineAsset>(); AssetDatabase.CreateAsset(a, PipePath); }
        var s = a.currentPlatformRenderPipelineSettings;
        s.supportRayTracing = true; s.supportedRayTracingMode = RenderPipelineSettings.SupportedRayTracingMode.Both;
        s.supportSSR = true; s.supportSSGI = true; s.supportSSAO = true; s.supportVolumetrics = true; s.supportMotionVectors = true;
        s.hdShadowInitParams.supportScreenSpaceShadows = true; s.hdShadowInitParams.maxScreenSpaceShadowSlots = 4;
        // Малюємо у 67% роздільності, а DLSS (або STP, якщо його немає) відновлює повну
        s.dynamicResolutionSettings.enabled = true; s.dynamicResolutionSettings.forceResolution = true; s.dynamicResolutionSettings.forcedPercentage = 67; s.dynamicResolutionSettings.minPercentage = 50;
        s.dynamicResolutionSettings.advancedUpscalerNames = new List<string> { AdvancedUpscalers.DLSS.ToString(), AdvancedUpscalers.STP.ToString() }; s.dynamicResolutionSettings.useMipBias = true;
        a.currentPlatformRenderPipelineSettings = s; EditorUtility.SetDirty(a); AssetDatabase.SaveAssets();
        GraphicsSettings.defaultRenderPipeline = a;
        int q = QualitySettings.GetQualityLevel(); for (int i = 0; i < QualitySettings.names.Length; i++) { QualitySettings.SetQualityLevel(i, false); QualitySettings.renderPipeline = a; QualitySettings.vSyncCount = 1; QualitySettings.skinWeights = SkinWeights.FourBones; } QualitySettings.SetQualityLevel(q, false);
        PlayerSettings.colorSpace = ColorSpace.Linear;
        PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.StandaloneWindows64, false); PlayerSettings.SetGraphicsAPIs(BuildTarget.StandaloneWindows64, new[] { GraphicsDeviceType.Direct3D12, GraphicsDeviceType.Direct3D11 });
    }

    static VolumeProfile Profile()
    {
        var p = ScriptableObject.CreateInstance<VolumeProfile>(); AssetDatabase.CreateAsset(p, Gen + "/Volume.asset");
        T Add<T>(bool all = false) where T : VolumeComponent { var c = p.Add<T>(all); c.name = typeof(T).Name; c.hideFlags = HideFlags.HideInInspector | HideFlags.HideInHierarchy; AssetDatabase.AddObjectToAsset(c, p); return c; }
        int custom = ScalableSettingLevelParameter.LevelCount;

        var env = Add<VisualEnvironment>(); env.skyType.Override((int)SkyType.HDRI); env.skyAmbientMode.Override(SkyAmbientMode.Dynamic);
        var sky = Add<HDRISky>(); sky.hdriSky.Override(Load<Cubemap>("Textures/sky.png")); sky.skyIntensityMode.Override(SkyIntensityMode.Multiplier); sky.multiplier.Override(4);
        var fog = Add<Fog>(); fog.enabled.Override(true); fog.colorMode.Override(FogColorMode.SkyColor); fog.meanFreePath.Override(95); fog.baseHeight.Override(3); fog.maximumHeight.Override(55); fog.maxFogDistance.Override(3000);
        fog.enableVolumetricFog.Override(true); fog.albedo.Override(new Color(.72f, .78f, .86f)); fog.anisotropy.Override(.55f); fog.depthExtent.Override(90); fog.globalLightProbeDimmer.Override(.8f);
        var ex = Add<Exposure>(); ex.mode.Override(ExposureMode.AutomaticHistogram); ex.limitMin.Override(-1.5f); ex.limitMax.Override(4); ex.compensation.Override(-.6f); ex.adaptationSpeedDarkToLight.Override(1.5f); ex.adaptationSpeedLightToDark.Override(1);

        var gi = Add<GlobalIllumination>(true); gi.quality.value = custom; gi.enable.value = true; gi.tracing.value = RayCastingMode.RayTracing; gi.mode.value = RayTracingMode.Performance; gi.fullResolution = false; gi.denoise = true; gi.rayLength = 60; gi.fullResolutionSS.value = false;
        var ssr = Add<ScreenSpaceReflection>(true); ssr.quality.value = custom; ssr.enabled.value = true; ssr.tracing.value = RayCastingMode.RayTracing; ssr.mode.value = RayTracingMode.Performance; ssr.fullResolution = true; ssr.denoise = true; ssr.minSmoothness = .55f; ssr.smoothnessFadeStart = .65f; ssr.rayLength = 90; ssr.usedAlgorithm.value = ScreenSpaceReflectionAlgorithm.PBRAccumulation;
        var ao = Add<ScreenSpaceAmbientOcclusion>(); ao.intensity.Override(.7f); ao.radius.Override(1.5f);
        var rt = Add<RayTracingSettings>(); rt.cullingMode.Override(RTASCullingMode.Sphere); rt.cullingDistance.Override(160); rt.directionalShadowRayLength.Override(120);
        var sh = Add<HDShadowSettings>(); sh.maxShadowDistance.Override(120);

        Add<Tonemapping>().mode.Override(TonemappingMode.ACES);
        var bl = Add<Bloom>(); bl.intensity.Override(.22f); bl.scatter.Override(.72f);
        var vg = Add<Vignette>(); vg.intensity.Override(.3f); vg.smoothness.Override(.45f);
        var gr = Add<FilmGrain>(); gr.type.Override(FilmGrainLookup.Medium2); gr.intensity.Override(.18f);
        var ca = Add<ColorAdjustments>(); ca.contrast.Override(10); ca.saturation.Override(-12);
        Add<MotionBlur>().intensity.Override(0);
        EditorUtility.SetDirty(p); return p;
    }

    // ---------- Матеріали ----------
    static readonly Dictionary<string, Material> mats = new();
    static T Load<T>(string p) where T : Object { var o = AssetDatabase.LoadAssetAtPath<T>("Assets/" + p); if (!o) throw new FileNotFoundException("Немає файлу Assets/" + p); return o; }
    static Texture2D Pic(string n) => Load<Texture2D>("Textures/" + n);
    static Color Gamma(float r, float g, float b) => new Color(Mathf.Clamp01(r), Mathf.Clamp01(g), Mathf.Clamp01(b)).gamma;

    static void Textures()
    {
        foreach (var g in AssetDatabase.FindAssets("t:Texture", new[] { "Assets/Textures" }))
            if (AssetImporter.GetAtPath(AssetDatabase.GUIDToAssetPath(g)) is TextureImporter t && !TextureRules.Apply(t)) t.SaveAndReimport();
    }

    static Material New(string name, string shader)
    {
        var s = Shader.Find(shader); if (!s) throw new Exception("Немає шейдера " + shader + ": пакет HDRP не встановився");
        return new Material(s) { name = name };
    }

    static Material Save(Material m) { HDMaterial.ValidateMaterial(m); AssetDatabase.CreateAsset(m, $"{Gen}/{m.name}.mat"); return m; }

    static Material Surface(int kind, Color32 c, bool dyn)
    {
        string key = $"{(dyn ? "d" : "s")}_{(kind < Tex.Length ? Tex[kind] : "glow")}_{c.r:x2}{c.g:x2}{c.b:x2}"; if (mats.TryGetValue(key, out var old)) return old;
        var m = New(key, "HDRP/Lit"); float r = c.r / 127.5f, g = c.g / 127.5f, b = c.b / 127.5f;
        if (kind >= Tex.Length)
        {
            m.SetColor("_BaseColor", Color.black); m.SetFloat("_Smoothness", .3f); m.SetFloat("_UseEmissiveIntensity", 0);
            m.SetColor("_EmissiveColor", new Color(r * r, g * g, b * b) * 4);
        }
        else
        {
            m.SetTexture("_BaseColorMap", Pic(Tex[kind] + "_c.jpg")); m.SetTexture("_NormalMap", Pic(Tex[kind] + "_n.jpg")); m.SetTexture("_MaskMap", Pic(Tex[kind] + "_m.png"));
            float e = dyn ? 1.3f : 2; m.SetColor("_BaseColor", Gamma(Mathf.Pow(r, e), Mathf.Pow(g, e), Mathf.Pow(b, e)));
            m.SetFloat("_SmoothnessRemapMin", dyn ? .05f : .16f); m.SetFloat("_SmoothnessRemapMax", 1); m.SetFloat("_NormalScale", 1.2f); // мокре від дощу
            if (!dyn) { m.SetFloat("_UVBase", 5); m.SetFloat("_ObjectSpaceUVMapping", 1); m.SetTextureScale("_BaseColorMap", Vector2.one * Scale[kind]); }
        }
        return mats[key] = Save(m);
    }

    // Земля: чотири шари, маска каже, де який. steep: замість трави скеля
    static Material Ground(bool steep)
    {
        var m = New(steep ? "ground_steep" : "ground_flat", "HDRP/LayeredLit"); m.SetFloat("_LayerCount", 4); m.SetTexture("_LayerMaskMap", Pic((steep ? "ground_steep" : "ground_flat") + "_k.png"));
        void Layer(int i, int kind, Color c, float lo, float hi, float bump)
        {
            m.SetTexture("_BaseColorMap" + i, Pic(Tex[kind] + "_c.jpg")); m.SetTexture("_NormalMap" + i, Pic(Tex[kind] + "_n.jpg")); m.SetTexture("_MaskMap" + i, Pic(Tex[kind] + "_m.png"));
            m.SetColor("_BaseColor" + i, c); m.SetFloat("_SmoothnessRemapMin" + i, lo); m.SetFloat("_SmoothnessRemapMax" + i, hi); m.SetFloat("_NormalScale" + i, bump);
            m.SetFloat("_UVBase" + i, kind == 2 ? 5 : 4); m.SetFloat("_TexWorldScale" + i, Scale[kind]);
        }
        Layer(0, 3, Gamma(.8f, .78f, .74f), .15f, 1, 1.2f); Layer(1, 0, Gamma(.85f, .85f, .85f), .2f, 1, 1.2f);
        Layer(2, steep ? 2 : 4, Gamma(.85f, .85f, .82f), .12f, .95f, 1.2f); Layer(3, 3, Gamma(.22f, .21f, .2f), .95f, .97f, .06f);
        m.SetFloat("_MetallicRemapMax3", 0); m.SetFloat("_AORemapMin3", 1);
        return Save(m);
    }

    static Material Glow(string name, string tex, Color light, bool add, float alpha = 1)
    {
        var m = New(name, "HDRP/Unlit"); m.SetFloat("_SurfaceType", 1); m.SetFloat("_BlendMode", add ? 1 : 0); m.SetFloat("_DoubleSidedEnable", 1); m.SetFloat("_EnableFogOnTransparent", 0);
        m.SetTexture("_UnlitColorMap", Pic(tex)); m.SetColor("_UnlitColor", new Color(0, 0, 0, alpha)); m.SetTexture("_EmissiveColorMap", Pic(tex)); m.SetColor("_EmissiveColor", light);
        return Save(m);
    }

    // ---------- Моделі ----------
    class Model { public Mesh mesh, staff; public Material[] mats, staffMats; public List<(string name, string parent, Vector3 at)> bones = new(); }
    static readonly Dictionary<string, Model> models = new();

    static string Str(BinaryReader r) => Encoding.UTF8.GetString(r.ReadBytes(r.ReadInt32()));
    static Vector3 V3(BinaryReader r) => new(r.ReadSingle(), r.ReadSingle(), r.ReadSingle());

    static Model Read(string name, Func<int, Color32, Material> pick)
    {
        using var r = new BinaryReader(new MemoryStream(Load<TextAsset>($"Data/{name}.bytes").bytes)); var o = new Model();
        int nv = r.ReadInt32(), ns = r.ReadInt32(), nb = r.ReadInt32(); var pos = new Vector3[nv]; var nrm = new Vector3[nv]; var uv = new Vector2[nv];
        for (int i = 0; i < nv; i++) pos[i] = V3(r); for (int i = 0; i < nv; i++) nrm[i] = V3(r).normalized; for (int i = 0; i < nv; i++) uv[i] = new Vector2(r.ReadSingle(), r.ReadSingle());
        var bw = new BoneWeight[nb > 0 ? nv : 0];
        if (nb > 0)
        {
            var bi = r.ReadBytes(nv * 4); var w = r.ReadBytes(nv * 4);
            for (int i = 0; i < nv; i++)
            {
                float t = Mathf.Max(1, w[i * 4] + w[i * 4 + 1] + w[i * 4 + 2] + w[i * 4 + 3]);
                bw[i] = new BoneWeight { boneIndex0 = bi[i * 4], boneIndex1 = bi[i * 4 + 1], boneIndex2 = bi[i * 4 + 2], boneIndex3 = bi[i * 4 + 3], weight0 = w[i * 4] / t, weight1 = w[i * 4 + 1] / t, weight2 = w[i * 4 + 2] / t, weight3 = w[i * 4 + 3] / t };
            }
        }
        var subs = new List<(Material m, int[] t)>();
        for (int s = 0; s < ns; s++) { int kind = r.ReadInt32(); var c = new Color32(r.ReadByte(), r.ReadByte(), r.ReadByte(), 255); var t = new int[r.ReadInt32()]; for (int i = 0; i < t.Length; i++) t[i] = r.ReadInt32(); subs.Add((pick(kind, c), t)); }
        for (int i = 0; i < nb; i++) { string n = Str(r), p = Str(r); o.bones.Add((n, p, Island.ToWorld(V3(r)))); }

        Mesh Make(string n, List<(Material m, int[] t)> l)
        {
            var m = new Mesh { name = n, indexFormat = nv > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16 }; m.vertices = pos; m.normals = nrm; m.uv = uv; m.subMeshCount = l.Count;
            for (int i = 0; i < l.Count; i++) m.SetTriangles(l[i].t, i, false);
            if (nb > 0) { m.boneWeights = bw; m.bindposes = o.bones.Select(b => Matrix4x4.Translate(-b.at)).ToArray(); }
            m.RecalculateBounds(); m.RecalculateTangents(); AssetDatabase.CreateAsset(m, $"{Gen}/{n}.mesh"); return m;
        }
        int staff = o.bones.FindIndex(b => b.name == "wpn");
        if (staff >= 0)
        {
            // Посох окремо: він не кидає тіні, інакше затуляв би власний ліхтар
            List<(Material, int[])> Part(bool want) => subs.Select(s => (s.m, s.t.Where((_, i) => (Heavy(bw[s.t[i - i % 3]]) == staff) == want).ToArray())).Where(s => s.Item2.Length > 0).ToList();
            var body = Part(false); var held = Part(true); o.mesh = Make(name, body); o.mats = body.Select(s => s.Item1).ToArray(); o.staff = Make(name + "_staff", held); o.staffMats = held.Select(s => s.Item1).ToArray();
        }
        else { o.mesh = Make(name, subs); o.mats = subs.Select(s => s.m).ToArray(); }
        return o;
    }

    static int Heavy(BoneWeight b) { float m = Mathf.Max(b.weight0, b.weight1, b.weight2, b.weight3); return b.weight0 == m ? b.boneIndex0 : b.weight1 == m ? b.boneIndex1 : b.weight2 == m ? b.boneIndex2 : b.boneIndex3; }

    static MeshRenderer Put(string name, Transform parent, Mesh mesh, params Material[] m)
    {
        var g = new GameObject(name); if (parent) g.transform.SetParent(parent, false); g.AddComponent<MeshFilter>().sharedMesh = mesh; var r = g.AddComponent<MeshRenderer>(); r.sharedMaterials = m; r.rayTracingMode = RTMode.Static; return r;
    }

    // ---------- Сцена ----------
    static void Scene(Action<float> step)
    {
        models.Clear(); var island = new GameObject("Острів").AddComponent<Island>(); island.data = Load<TextAsset>("Data/island.bytes"); var root = island.transform;
        var flat = Ground(false); var steep = Ground(true); var ground = Read("ground", (k, _) => k == 101 ? steep : flat); Put("Земля", root, ground.mesh, ground.mats).rayTracingMode = RTMode.Static;

        var fires = new List<Vector3>(); var tufts = new List<Vector4>();
        using (var r = new BinaryReader(new MemoryStream(island.data.bytes)))
        {
            int g = r.ReadInt32(); r.ReadSingle(); r.BaseStream.Seek((g + 1) * (g + 1) * 4, SeekOrigin.Current); r.BaseStream.Seek(r.ReadInt32() * 20, SeekOrigin.Current); V3(r);
            for (int n = r.ReadInt32(); n > 0; n--) fires.Add(Island.ToWorld(V3(r))); for (int n = r.ReadInt32(); n > 0; n--) V3(r);
            int kinds = r.ReadInt32();
            for (int i = 0; i < kinds; i++)
            {
                string name = Str(r); step(.3f + .5f * i / kinds); var m = Read(name, (k, c) => Surface(k, c, false)); var group = new GameObject(name).transform; group.SetParent(root, false);
                for (int n = r.ReadInt32(); n > 0; n--)
                {
                    var t = Put(name, group, m.mesh, m.mats).transform; t.localPosition = V3(r); t.localRotation = new Quaternion(r.ReadSingle(), r.ReadSingle(), r.ReadSingle(), r.ReadSingle()).normalized; t.localScale = Vector3.one * r.ReadSingle();
                }
            }
            for (int n = r.ReadInt32(); n > 0; n--) tufts.Add(new Vector4(r.ReadSingle(), r.ReadSingle(), r.ReadSingle(), r.ReadSingle()));
        }
        Grass(tufts, root); step(.85f);

        // Море
        var seaMat = New("sea", "HDRP/Lit"); seaMat.SetColor("_BaseColor", Gamma(.006f, .01f, .013f)); seaMat.SetFloat("_Smoothness", .93f); seaMat.SetTexture("_NormalMap", Pic("waves_n.png")); seaMat.SetFloat("_NormalScale", .55f); Save(seaMat);
        var plane = new Mesh { name = "sea", vertices = new[] { new Vector3(-900, 0, -900), new Vector3(-900, 0, 900), new Vector3(900, 0, 900), new Vector3(900, 0, -900) }, normals = Enumerable.Repeat(Vector3.up, 4).ToArray(), uv = new[] { Vector2.zero, Vector2.up, Vector2.one, Vector2.right }, triangles = new[] { 0, 1, 2, 0, 2, 3 } };
        plane.RecalculateTangents(); AssetDatabase.CreateAsset(plane, Gen + "/sea.mesh"); var sea = Put("Море", null, plane, seaMat); sea.transform.position = Vector3.up * -3.5f; sea.shadowCastingMode = ShadowCastingMode.Off;

        // Місяць
        var moonDir = Island.ToWorld(new Vector3(.55f, .5f, .67f).normalized); var moonLight = Lamp("Місячне світло", null, LightType.Directional, new Color(.64f, .75f, 1), 3.2f, 0);
        moonLight.transform.rotation = Quaternion.LookRotation(-moonDir); moonLight.GetComponent<Light>().shadows = LightShadows.Soft; moonLight.interactsWithSky = false; moonLight.angularDiameter = .6f; moonLight.sunLightConeAngle = .7f; moonLight.volumetricDimmer = 1.4f; moonLight.SetShadowResolutionOverride(true); moonLight.SetShadowResolution(2048);
        var moon = Put("Місяць", null, Resources.GetBuiltinResource<Mesh>("Quad.fbx"), Glow("moon", "moon_g.png", new Color(5, 5.2f, 5.4f), true)); moon.transform.localScale = Vector3.one * 105; Ghost(moon);

        // Вогнища
        var flame = Glow("flame", "flame_g.png", new Color(5, 4, 3), true); var ember = Glow("ember", "glow_g.png", new Color(12, 4, 1), true); var fireLights = new List<Light>(); var fireRoot = new GameObject("Вогні").transform;
        foreach (var f in fires)
        {
            var g = new GameObject("Вогонь").transform; g.SetParent(fireRoot, false); g.position = f; Flame(g, flame); Embers(g, ember);
            var l = Lamp("Світло", g, LightType.Point, new Color(1, .5f, .19f), 90, 19); l.transform.localPosition = Vector3.up * .35f; l.volumetricDimmer = .8f; l.SetShadowResolutionOverride(true); l.SetShadowResolution(512); fireLights.Add(l.GetComponent<Light>());
        }

        // Герой
        var hero = Hero(ember, out var lantern);
        var camGo = new GameObject("Камера") { tag = "MainCamera" }; var cam = camGo.AddComponent<Camera>(); cam.fieldOfView = 62; cam.nearClipPlane = .1f; cam.farClipPlane = 1800; cam.allowDynamicResolution = true; camGo.AddComponent<AudioListener>(); hero.cam = cam;
        var hd = camGo.GetComponent<HDAdditionalCameraData>(); if (!hd) hd = camGo.AddComponent<HDAdditionalCameraData>();
        hd.clearColorMode = HDAdditionalCameraData.ClearColorMode.Sky; hd.antialiasing = HDAdditionalCameraData.AntialiasingMode.TemporalAntialiasing; hd.allowDynamicResolution = true; hd.allowDeepLearningSuperSampling = true; hd.customRenderingSettings = true;
        foreach (var f in new[] { FrameSettingsField.RayTracing, FrameSettingsField.SSR, FrameSettingsField.SSGI, FrameSettingsField.SSAO, FrameSettingsField.ScreenSpaceShadows, FrameSettingsField.ShadowMaps, FrameSettingsField.Volumetrics, FrameSettingsField.ReprojectionForVolumetrics, FrameSettingsField.AtmosphericScattering, FrameSettingsField.MotionVectors, FrameSettingsField.ObjectMotionVectors })
        { hd.renderingPathCustomFrameSettingsOverrideMask.mask[(uint)f] = true; hd.renderingPathCustomFrameSettings.SetEnabled(f, true); }
        camGo.transform.position = hero.transform.position + new Vector3(0, 2.5f, -6);

        var vol = new GameObject("Атмосфера").AddComponent<Volume>(); vol.isGlobal = true; vol.priority = 10; vol.sharedProfile = Profile();
        var atm = vol.gameObject.AddComponent<Atmosphere>(); atm.cam = camGo.transform; atm.volume = vol; atm.moon = moon.transform; atm.moonLight = moonLight.GetComponent<Light>(); atm.fires = fireLights.ToArray(); atm.sea = sea; atm.tracedLights = new[] { moonLight, lantern }; atm.rain = Rain();
    }

    static HDAdditionalLightData Lamp(string name, Transform parent, LightType type, Color c, float power, float range)
    {
        var g = new GameObject(name); if (parent) g.transform.SetParent(parent, false); var l = g.AddHDLight(type); var k = g.GetComponent<Light>();
        k.useColorTemperature = false; k.color = c.gamma; k.lightUnit = type == LightType.Directional ? LightUnit.Lux : LightUnit.Candela; k.intensity = power; k.shadows = LightShadows.None; if (range > 0) k.range = range; l.affectsVolumetric = true; l.numRayTracingSamples = 1; l.filterTracedShadow = true; return l;
    }

    // Не потрапляє ні в тіні, ні у відображення
    static void Ghost(Renderer r) { r.shadowCastingMode = ShadowCastingMode.Off; r.receiveShadows = false; r.rayTracingMode = RTMode.Off; r.motionVectorGenerationMode = MotionVectorGenerationMode.Camera; }

    static Hero Hero(Material glow, out HDAdditionalLightData lamp)
    {
        var m = Read("hero", (k, c) => Surface(k, c, true)); var go = new GameObject("Ліхтарник"); var hero = go.AddComponent<Hero>(); var rig = go.AddComponent<HeroRig>(); hero.rig = rig;
        var map = new Dictionary<string, (Transform t, Vector3 at)>();
        foreach (var b in m.bones)
        {
            // Передпліччя висить на плечі, а гомілка на стегні
            string p = b.name.StartsWith("lo") ? "up" + b.name.Substring(2) : b.name.StartsWith("sh") ? "th" + b.name.Substring(2) : b.parent;
            var t = new GameObject(b.name).transform; if (p == "") { t.SetParent(go.transform, false); t.localPosition = b.at; } else { t.SetParent(map[p].t, false); t.localPosition = b.at - map[p].at; } map[b.name] = (t, b.at);
        }
        rig.bones = m.bones.Select(b => map[b.name].t).ToArray();
        SkinnedMeshRenderer Skin(string n, Mesh mesh, Material[] mt) { var g = new GameObject(n); g.transform.SetParent(go.transform, false); var s = g.AddComponent<SkinnedMeshRenderer>(); s.sharedMesh = mesh; s.sharedMaterials = mt; s.bones = rig.bones; s.rootBone = map["root"].t; s.localBounds = new Bounds(Vector3.zero, Vector3.one * 5); s.updateWhenOffscreen = false; s.rayTracingMode = RTMode.DynamicGeometry; return s; }
        Skin("Тіло", m.mesh, m.mats); Skin("Посох", m.staff, m.staffMats).shadowCastingMode = ShadowCastingMode.Off;
        lamp = Lamp("Ліхтар", map["wpn"].t, LightType.Point, new Color(1, .58f, .26f), 42, 20); lamp.transform.localPosition = new Vector3(0, 0, .92f); lamp.GetComponent<Light>().shadows = LightShadows.Soft; lamp.SetShadowResolutionOverride(true); lamp.SetShadowResolution(512); lamp.volumetricDimmer = .5f;
        rig.lantern = lamp.transform; hero.lantern = lamp.GetComponent<Light>();

        // Іскра
        var spark = new GameObject("Іскра"); var core = Put("Ядро", spark.transform, Resources.GetBuiltinResource<Mesh>("Sphere.fbx"), Surface(12, new Color32(254, 140, 60, 255), true)); core.transform.localScale = Vector3.one * .13f; Ghost(core);
        var trail = spark.AddComponent<TrailRenderer>(); trail.sharedMaterial = glow; trail.time = .09f; trail.startWidth = .16f; trail.endWidth = 0; trail.minVertexDistance = .2f; Ghost(trail);
        var sl = Lamp("Світло", spark.transform, LightType.Point, new Color(1, .55f, .22f), 22, 9); sl.affectsVolumetric = false;
        hero.sparkPrefab = PrefabUtility.SaveAsPrefabAsset(spark, Gen + "/Spark.prefab"); Object.DestroyImmediate(spark);
        go.transform.position = new Vector3(0, 6, 0); return hero;
    }

    // ---------- Частинки ----------
    static ParticleSystem Particles(string name, Transform parent, Material m)
    {
        var g = new GameObject(name); if (parent) g.transform.SetParent(parent, false); var p = g.AddComponent<ParticleSystem>(); var r = g.GetComponent<ParticleSystemRenderer>(); r.sharedMaterial = m; Ghost(r); r.sortMode = ParticleSystemSortMode.None; r.maxParticleSize = 1; return p;
    }

    static void Flame(Transform at, Material m)
    {
        var p = Particles("Полум'я", at, m); p.transform.localRotation = Quaternion.Euler(-90, 0, 0); var a = p.main; a.loop = true; a.prewarm = true; a.startLifetime = new ParticleSystem.MinMaxCurve(.35f, .75f); a.startSpeed = new ParticleSystem.MinMaxCurve(.7f, 1.6f); a.startSize = new ParticleSystem.MinMaxCurve(.28f, .55f); a.startRotation = new ParticleSystem.MinMaxCurve(-.35f, .35f); a.simulationSpace = ParticleSystemSimulationSpace.World; a.maxParticles = 60;
        var e = p.emission; e.rateOverTime = 34; var s = p.shape; s.shapeType = ParticleSystemShapeType.Cone; s.angle = 7; s.radius = .17f;
        var z = p.sizeOverLifetime; z.enabled = true; z.size = new ParticleSystem.MinMaxCurve(1, new AnimationCurve(new Keyframe(0, .45f), new Keyframe(.25f, 1), new Keyframe(1, 0)));
    }

    static void Embers(Transform at, Material m)
    {
        var p = Particles("Жарини", at, m); p.transform.localRotation = Quaternion.Euler(-90, 0, 0); var a = p.main; a.loop = true; a.startLifetime = new ParticleSystem.MinMaxCurve(1, 2.6f); a.startSpeed = new ParticleSystem.MinMaxCurve(.8f, 2); a.startSize = new ParticleSystem.MinMaxCurve(.025f, .06f); a.simulationSpace = ParticleSystemSimulationSpace.World; a.maxParticles = 30;
        var e = p.emission; e.rateOverTime = 6; var s = p.shape; s.shapeType = ParticleSystemShapeType.Cone; s.angle = 18; s.radius = .2f; var n = p.noise; n.enabled = true; n.strength = .7f; n.frequency = .8f;
        var z = p.sizeOverLifetime; z.enabled = true; z.size = new ParticleSystem.MinMaxCurve(1, AnimationCurve.Linear(0, 1, 1, 0));
    }

    static Transform Rain()
    {
        var m = New("rain", "HDRP/Unlit"); m.SetFloat("_SurfaceType", 1); m.SetFloat("_BlendMode", 0); m.SetFloat("_DoubleSidedEnable", 1); m.SetTexture("_UnlitColorMap", Pic("glow_g.png")); m.SetColor("_UnlitColor", new Color(.5f, .57f, .66f, .2f)); Save(m);
        var p = Particles("Дощ", null, m); var a = p.main; a.loop = true; a.prewarm = false; a.startLifetime = .95f; a.startSpeed = 0; a.startSize = new ParticleSystem.MinMaxCurve(.012f, .022f); a.simulationSpace = ParticleSystemSimulationSpace.World; a.maxParticles = 4000;
        var e = p.emission; e.rateOverTime = 3200; var s = p.shape; s.shapeType = ParticleSystemShapeType.Box; s.scale = new Vector3(36, 3, 36);
        var v = p.velocityOverLifetime; v.enabled = true; v.space = ParticleSystemSimulationSpace.World; v.x = -1.6f; v.y = -25; v.z = .8f;
        var r = p.GetComponent<ParticleSystemRenderer>(); r.renderMode = ParticleSystemRenderMode.Stretch; r.velocityScale = .024f; r.lengthScale = 1; return p.transform;
    }

    // Трава: кущики зшиті в кілька великих сіток
    static void Grass(List<Vector4> tufts, Transform root)
    {
        var m = New("grass_blades", "HDRP/Lit"); m.SetColor("_BaseColor", Gamma(.075f, .078f, .04f)); m.SetFloat("_Smoothness", .42f); m.SetFloat("_DoubleSidedEnable", 1); m.SetFloat("_DoubleSidedNormalMode", 2); Save(m);
        var group = new GameObject("Трава").transform; group.SetParent(root, false); var rnd = new System.Random(5); float R() => (float)rnd.NextDouble(); int id = 0;
        foreach (var cell in tufts.GroupBy(t => (Mathf.FloorToInt(t.x / 34), Mathf.FloorToInt(t.z / 34))))
        {
            var P = new List<Vector3>(); var N = new List<Vector3>(); var T = new List<int>();
            foreach (var t in cell)
                for (int i = 0; i < 8; i++)
                {
                    float a = R() * 6.283f, d = .05f + R() * .28f, h = (.3f + R() * .42f) * t.w, w = .016f; var o = new Vector3(t.x + Mathf.Sin(a) * d, t.y, t.z + Mathf.Cos(a) * d); var bend = new Vector3(Mathf.Sin(a), 0, Mathf.Cos(a)) * h * .5f; var side = new Vector3(Mathf.Cos(a), 0, -Mathf.Sin(a)) * w; int k = P.Count;
                    P.Add(o - side); P.Add(o + side); P.Add(o + bend * .35f + side * .7f + Vector3.up * h * .6f); P.Add(o + bend * .35f - side * .7f + Vector3.up * h * .6f); P.Add(o + bend + Vector3.up * h);
                    var n = new Vector3(Mathf.Sin(a) * .4f, .8f, Mathf.Cos(a) * .4f).normalized; for (int j = 0; j < 5; j++) N.Add(n); T.AddRange(new[] { k, k + 1, k + 2, k, k + 2, k + 3, k + 3, k + 2, k + 4 });
                }
            var mesh = new Mesh { name = "grass" + id, indexFormat = IndexFormat.UInt32 }; mesh.SetVertices(P); mesh.SetNormals(N); mesh.SetUVs(0, P.Select(p => new Vector2(p.x, p.z)).ToList()); mesh.SetTriangles(T, 0); mesh.RecalculateTangents(); mesh.RecalculateBounds(); AssetDatabase.CreateAsset(mesh, $"{Gen}/grass{id++}.mesh");
            var r = Put("Трава", group, mesh, m); r.shadowCastingMode = ShadowCastingMode.Off; r.rayTracingMode = RTMode.Off;
        }
    }
}
