using System.Collections.Generic;
using UnityEngine;

/// <summary>Скелет Ліхтарника та його поза: хода, прицілювання, плащ. Рахується у просторі острова.</summary>
public class HeroRig : MonoBehaviour
{
    public class Bone
    {
        public Transform t; public Vector3 home, p; public Quaternion q = Quaternion.identity;
        public void Rot(float x, float y, float z) => q = Euler(x, y, z);
        public void Apply() { t.localPosition = Island.ToWorld(p); t.localRotation = Island.ToWorld(q); }
    }

    public struct State { public float time, phase, move, pitch, kick, squash, lean; public bool air, aim, dash; }

    public Transform[] bones;
    public Transform lantern;
    const float Forearm = .28f, Shin = .41f;

    readonly Dictionary<string, Bone> J = new();
    float run, aim, air;
    static readonly Vector3 ElbowL = new(-.7f, -1, -.5f), ElbowR = new(.7f, -1, -.5f), Knee = new(0, 0, 1);

    void Awake()
    {
        foreach (var t in bones)
        {
            var home = Island.ToWorld(t.localPosition);
            J[t.name] = new Bone { t = t, home = home, p = home };
        }
    }

    static Quaternion Euler(float x, float y, float z) => Quaternion.Euler(x * Mathf.Rad2Deg, y * Mathf.Rad2Deg, z * Mathf.Rad2Deg);

    // Двокісткова кінематика: верхня кістка тягнеться до цілі, лікоть або коліно дивиться у бік hint
    static void Reach(Bone up, Bone lo, float l2, Vector3 target, Vector3 hint)
    {
        float l1 = lo.home.magnitude; var dir = target - up.p; float d = Mathf.Clamp(dir.magnitude, .05f, (l1 + l2) * .998f); dir.Normalize();
        float a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Mathf.Sqrt(Mathf.Max(0, l1 * l1 - a * a));
        var side = (hint - dir * Vector3.Dot(hint, dir)).normalized; var elbow = dir * a + side * h; var lower = (dir * d - elbow).normalized;
        up.q = Quaternion.FromToRotation(lo.home.normalized, elbow.normalized);
        lo.q = Quaternion.Inverse(up.q) * Quaternion.FromToRotation(Vector3.down, lower);
    }

    void Grip(string side, float z)
    {
        var w = J["wpn"]; Reach(J["up" + side], J["lo" + side], Forearm, w.p + w.q * new Vector3(0, 0, z), side == "L" ? ElbowL : ElbowR);
    }

    public void Pose(in State o, float dt)
    {
        float e(float r) => 1 - Mathf.Exp(-dt * r);
        run = Mathf.Lerp(run, o.move, e(12)); aim = Mathf.Lerp(aim, o.aim ? 1 : 0, e(18)); air = Mathf.Lerp(air, o.air ? 1 : 0, e(12));
        float a = o.phase, A = aim, c = 1 - A, r = run * (1 - air), T = o.time, sin = Mathf.Sin(a);
        float breath = Mathf.Sin(T * 1.7f) * .012f, bob = Mathf.Abs(sin) * .06f * r - o.squash * .2f - .03f * A;
        Bone root = J["root"], torso = J["torso"], w = J["wpn"], upR = J["upR"], loR = J["loR"];

        root.p = root.home + Vector3.up * bob; root.Rot(0, sin * .12f * r, 0);
        float lean = .04f + r * .2f * (1 - A * .5f) + breath + (o.dash ? .45f : 0);
        torso.Rot(lean, -sin * .2f * r * c - .3f * A, o.lean * -.1f);
        J["head"].Rot(-lean * .8f - o.pitch * .5f * A, .3f * A + c * (1 - r) * Mathf.Sin(T * .6f) * .22f, 0);

        for (int i = 0; i < 2; i++)
        {
            float x = i == 0 ? -1 : 1, f = a + i * Mathf.PI, up = Mathf.Max(0, Mathf.Sin(f));
            float y = .09f + up * .3f * r, z = Mathf.Cos(f) * .4f * r + (1 - r) * x * .1f;
            var foot = new Vector3(x * .13f, Mathf.Lerp(y, .42f + (x > 0 ? .2f : 0), air) - root.p.y, Mathf.Lerp(z, x * .22f, air));
            Reach(J[i == 0 ? "thL" : "thR"], J[i == 0 ? "shL" : "shR"], Shin, foot, Knee);
        }

        // Посох: на прицілі горизонтально, інакше ліхтар піднято над плечем
        w.p = new Vector3(Mathf.Lerp(-.27f, -.2f, A), Mathf.Lerp(.16f + Mathf.Sin(a * 2) * .02f * r, .4f, A), Mathf.Lerp(.24f, .26f, A) - o.kick * .1f);
        w.Rot(Mathf.Lerp(-1.02f - lean + Mathf.Sin(T * 1.3f) * .02f, -o.pitch - lean + .02f - o.kick * .1f, A), Mathf.Lerp(-.42f, .3f, A), 0);
        Grip("L", -.12f);
        Quaternion gu = default, gl = default; if (A > .02f) { Grip("R", .3f); gu = upR.q; gl = loR.q; }
        upR.Rot(-sin * .7f * r - .08f, 0, .12f + air * .25f); loR.Rot(-.25f - r * .7f, 0, 0);
        if (A > .02f) { upR.q = Quaternion.Slerp(upR.q, gu, A); loR.q = Quaternion.Slerp(loR.q, gl, A); }

        float flow = .06f + r * .42f + air * .5f + (o.dash ? .7f : 0);
        for (int i = 0; i < 3; i++)
            J[i == 0 ? "cape1" : i == 1 ? "cape2" : "cape3"].Rot(flow * (i > 0 ? .28f : .62f) - (i > 0 ? 0 : lean) + Mathf.Sin(T * (3 + r * 4) - i * .9f) * (.03f + r * .05f), 0, Mathf.Sin(T * 1.9f - i) * .03f);

        foreach (var b in J.Values) b.Apply();
    }
}
