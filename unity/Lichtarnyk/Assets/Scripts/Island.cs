using System.IO;
using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Острів: висоти, перешкоди й точки. Уся гра рахується у «просторі острова» (той самий, що в браузерній версії),
/// а на екран потрапляє дзеркально по X: для цього є ToWorld.
/// </summary>
public class Island : MonoBehaviour
{
    public struct Block { public float x, z, r, top; public bool soft; }

    public TextAsset data;
    public static Island I;

    int grid; float size, cell; float[] h;
    public readonly List<Block> blocks = new();
    public Vector3 spawn;

    public static Vector3 ToWorld(Vector3 v) => new(-v.x, v.y, v.z);
    public static Quaternion ToWorld(Quaternion q) => new(q.x, -q.y, -q.z, q.w);

    void Awake() { I = this; Load(); }

    void Load()
    {
        using var r = new BinaryReader(new MemoryStream(data.bytes));
        grid = r.ReadInt32(); size = r.ReadSingle(); cell = size / grid;
        h = new float[(grid + 1) * (grid + 1)];
        for (int i = 0; i < h.Length; i++) h[i] = r.ReadSingle();
        int n = r.ReadInt32();
        for (int i = 0; i < n; i++) blocks.Add(new Block { x = r.ReadSingle(), z = r.ReadSingle(), r = r.ReadSingle(), top = r.ReadSingle(), soft = r.ReadInt32() != 0 });
        spawn = new Vector3(r.ReadSingle(), r.ReadSingle(), r.ReadSingle());
        spawn.y = Floor(spawn.x, spawn.z, 60) + .1f;
    }

    public float Ground(float x, float z)
    {
        float fx = Mathf.Clamp((x + size / 2) / cell, 0, grid - .001f), fz = Mathf.Clamp((z + size / 2) / cell, 0, grid - .001f);
        int i = (int)fx, j = (int)fz, w = grid + 1, q = j * w + i; float u = fx - i, v = fz - j;
        return u + v < 1
            ? h[q] + (h[q + 1] - h[q]) * u + (h[q + w] - h[q]) * v
            : h[q + w + 1] + (h[q + w] - h[q + w + 1]) * (1 - u) + (h[q + 1] - h[q + w + 1]) * (1 - v);
    }

    /// <summary>Опора під ногами з урахуванням каменів, на які можна застрибнути.</summary>
    public float Floor(float x, float z, float feet)
    {
        float g = Ground(x, z);
        foreach (var c in blocks)
            if (!c.soft && c.top > g && feet >= c.top - .6f && Sq(c.x - x, c.z - z) < (c.r + .25f) * (c.r + .25f)) g = c.top;
        return g;
    }

    /// <summary>Виштовхує тіло з перешкод.</summary>
    public void Push(ref Vector3 p, float r, float feet)
    {
        foreach (var c in blocks)
        {
            float dx = p.x - c.x, dz = p.z - c.z, m = c.r + r;
            if (Mathf.Abs(dx) > m || Mathf.Abs(dz) > m || feet >= c.top - .6f) continue;
            float d = Mathf.Max(.01f, Mathf.Sqrt(Sq(dx, dz)));
            if (d < m) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; }
        }
    }

    /// <summary>Чи стоїть у точці стіна або колона.</summary>
    public bool Solid(Vector3 p, float pad)
    {
        foreach (var c in blocks) if (!c.soft && p.y < c.top && Sq(c.x - p.x, c.z - p.z) < (c.r + pad) * (c.r + pad)) return true;
        return false;
    }

    static float Sq(float a, float b) => a * a + b * b;
}
