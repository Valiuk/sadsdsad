using System.Collections.Generic;
using UnityEngine;
using UnityEngine.InputSystem;

/// <summary>Рух Ліхтарника, камера з-за плеча та іскри з ліхтаря.</summary>
public class Hero : MonoBehaviour
{
    public HeroRig rig;
    public Camera cam;
    public Light lantern;
    public GameObject sparkPrefab;
    public float sensitivity = .0022f;

    const float Speed = 8.6f, Gravity = 27, JumpSpeed = 11.5f, FireRate = 5.2f, SparkSpeed = 58;

    Vector3 p, v, dashDir, safe; // простір острова
    float yaw = .5f, pitch = .02f, body = .5f, phase, dash, dashCd, squash, kick, shoot, fireCd, lean, camLen = 9, glow;
    bool ground, ready;

    class Spark { public Transform t; public Vector3 p, v; public float life; }
    readonly List<Spark> sparks = new();
    readonly Stack<Transform> pool = new();

    public Vector3 Position => p;
    Vector3 Fwd => new(Mathf.Sin(yaw) * Mathf.Cos(pitch), Mathf.Sin(pitch), Mathf.Cos(yaw) * Mathf.Cos(pitch));
    Vector3 Right => new(-Mathf.Cos(yaw), 0, Mathf.Sin(yaw));

    void Start() { p = safe = Island.I.spawn; ready = true; }

    void Update()
    {
        if (!ready) return;
        float dt = Mathf.Min(Time.deltaTime, .05f);
        var kb = Keyboard.current; var mouse = Mouse.current;
        bool locked = Cursor.lockState == CursorLockMode.Locked, justLocked = false;
        if (mouse != null && !locked && mouse.leftButton.wasPressedThisFrame) { Cursor.lockState = CursorLockMode.Locked; Cursor.visible = false; justLocked = true; }
        if (kb != null && locked && kb.escapeKey.wasPressedThisFrame) { Cursor.lockState = CursorLockMode.None; Cursor.visible = true; }

        Vector3 move = Vector3.zero; bool fire = false, sprint = false;
        if (locked && !justLocked)
        {
            if (mouse != null)
            {
                var d = mouse.delta.ReadValue(); yaw -= d.x * sensitivity; pitch = Mathf.Clamp(pitch + d.y * sensitivity, -1.1f, 1.1f);
                fire = mouse.leftButton.isPressed;
            }
            if (kb != null)
            {
                float f = (kb.wKey.isPressed ? 1 : 0) - (kb.sKey.isPressed ? 1 : 0), s = (kb.dKey.isPressed ? 1 : 0) - (kb.aKey.isPressed ? 1 : 0);
                move = new Vector3(Mathf.Sin(yaw), 0, Mathf.Cos(yaw)) * f + Right * s; if (move.sqrMagnitude > 1) move.Normalize();
                sprint = kb.leftShiftKey.isPressed && !fire;
                if (kb.spaceKey.wasPressedThisFrame && ground) { v.y = JumpSpeed; ground = false; }
                if (kb.qKey.wasPressedThisFrame && dashCd <= 0) { dashDir = move.sqrMagnitude > .01f ? move.normalized : new Vector3(Mathf.Sin(yaw), 0, Mathf.Cos(yaw)); dash = .22f; dashCd = 2.5f; v.y = Mathf.Max(v.y, 2); }
            }
        }

        Walk(dt, move, sprint);
        shoot = Mathf.Max(0, shoot - dt); fireCd -= dt; dashCd -= dt; squash = Mathf.Max(0, squash - dt * 5); kick = Mathf.Max(0, kick - dt * 9); glow = Mathf.Max(0, glow - dt * 6);
        bool shot = fire && fireCd <= 0; if (shot) { fireCd = 1 / FireRate; shoot = .55f; }
        Animate(dt);
        Look(dt);
        if (shot) Fire();
        Fly(dt);
        lantern.intensity = 42 * (1 + .05f * Mathf.Sin(Time.time * 9) + .04f * Mathf.Sin(Time.time * 21.7f)) + glow * 60;
    }

    void Walk(float dt, Vector3 move, bool sprint)
    {
        float sp = Speed * (sprint ? 1.42f : 1), k = 1 - Mathf.Exp(-dt * (ground ? 13 : 5));
        if (dash > 0)
        {
            dash -= dt; v.x = dashDir.x * 40; v.z = dashDir.z * 40;
            if (dash <= 0) { v.x *= .3f; v.z *= .3f; }
        }
        else { v.x = Mathf.Lerp(v.x, move.x * sp, k); v.z = Mathf.Lerp(v.z, move.z * sp, k); }

        var isle = Island.I; v.y -= Gravity * dt; float was = p.y; p += v * dt; isle.Push(ref p, .5f, was);
        float h = isle.Floor(p.x, p.z, was);
        if (p.y <= h || (ground && v.y <= 0 && p.y - h < .55f))
        {
            if (!ground && v.y < -9) squash = 1;
            p.y = h; v.y = 0; ground = true; if (h > 1) safe = p;
        }
        else ground = false;
        // Упав у море: повертаємо на останнє безпечне місце, трохи ближче до середини острова
        if (p.y < -5) { p = Vector3.Lerp(safe, isle.spawn, .12f); p.y = isle.Floor(p.x, p.z, 60) + 3; v = Vector3.zero; }
    }

    void Animate(float dt)
    {
        float hv = new Vector2(v.x, v.z).magnitude, side = Vector3.Dot(v, Right), ahead = v.x * Mathf.Sin(yaw) + v.z * Mathf.Cos(yaw);
        phase += hv * dt * 1.05f; lean = Mathf.Lerp(lean, Mathf.Clamp(side / 11, -1, 1), 1 - Mathf.Exp(-dt * 10));
        float want = shoot > 0 || hv < 1.5f ? yaw : Mathf.Atan2(v.x, v.z), turn = Mathf.DeltaAngle(body * Mathf.Rad2Deg, want * Mathf.Rad2Deg) * Mathf.Deg2Rad;
        if (hv > 1.5f || shoot > 0 || Mathf.Abs(turn) > .9f) body += turn * (1 - Mathf.Exp(-dt * 16));
        transform.SetPositionAndRotation(Island.ToWorld(p), Quaternion.Euler(0, -body * Mathf.Rad2Deg, 0));
        rig.Pose(new HeroRig.State
        {
            time = Time.time, phase = ahead < -2 && shoot > 0 ? -phase : phase, move = Mathf.Clamp01(hv / 7), pitch = pitch, kick = kick, squash = squash,
            lean = shoot > 0 ? lean : 0, air = !ground, aim = shoot > 0, dash = dash > 0
        }, dt);
    }

    void Look(float dt)
    {
        var isle = Island.I; var c = p + Vector3.up * 2.15f + Right * 1.15f - Fwd * 5.2f;
        float floor = isle.Floor(c.x, c.z, 1000), g = Mathf.Max(isle.Ground(c.x, c.z), floor < p.y + 3 ? floor : -99) + .35f; if (c.y < g) c.y = g;
        // Камера не заходить за стіни
        var head = p + Vector3.up * 1.9f; var back = c - head; float len = back.magnitude, ok = len; back /= len;
        for (float t = .8f; t < len; t += .25f) if (isle.Solid(head + back * t, .25f)) { ok = Mathf.Max(1.1f, t - .3f); break; }
        camLen = ok < camLen ? ok : Mathf.Lerp(camLen, ok, 1 - Mathf.Exp(-dt * 6)); if (camLen < len) c = head + back * camLen;
        cam.transform.SetPositionAndRotation(Island.ToWorld(c), Quaternion.LookRotation(Island.ToWorld(Fwd), Vector3.up));
    }

    // Іскра летить туди, куди дивиться середина екрана
    void Fire()
    {
        var eye = Island.ToWorld(cam.transform.position); var f = Fwd; var aim = eye + f * 60;
        for (float t = 6; t < 60; t += .5f) { var q = eye + f * t; if (q.y < Island.I.Ground(q.x, q.z) || Island.I.Solid(q, 0)) { aim = q; break; } }
        var from = Island.ToWorld(rig.lantern.position);
        var t1 = pool.Count > 0 ? pool.Pop() : Instantiate(sparkPrefab).transform; t1.position = Island.ToWorld(from);
        foreach (var tr in t1.GetComponentsInChildren<TrailRenderer>(true)) tr.Clear();
        t1.gameObject.SetActive(true); sparks.Add(new Spark { t = t1, p = from, v = (aim - from).normalized * SparkSpeed, life = 1.6f }); kick = 1; glow = 1;
    }

    void Fly(float dt)
    {
        for (int i = sparks.Count - 1; i >= 0; i--)
        {
            var s = sparks[i]; s.life -= dt; s.p += s.v * dt; s.t.position = Island.ToWorld(s.p);
            if (s.life > 0 && s.p.y > Island.I.Ground(s.p.x, s.p.z) && !Island.I.Solid(s.p, 0)) continue;
            s.t.gameObject.SetActive(false); pool.Push(s.t); sparks.RemoveAt(i);
        }
    }
}
