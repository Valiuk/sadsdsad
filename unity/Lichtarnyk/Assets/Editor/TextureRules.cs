using UnityEditor;
using UnityEngine;

/// <summary>Правила імпорту: _n нормалі, _m і _k дані, _g світіння, sky небо.</summary>
class TextureRules : AssetPostprocessor
{
    public const string Folder = "Assets/Textures/";
    public override uint GetVersion() => 3;

    void OnPreprocessTexture() { if (assetPath.StartsWith(Folder)) Apply((TextureImporter)assetImporter); }

    public static bool Apply(TextureImporter t)
    {
        string n = System.IO.Path.GetFileNameWithoutExtension(t.assetPath);
        bool normal = n.EndsWith("_n"), data = n.EndsWith("_m") || n.EndsWith("_k"), glow = n.EndsWith("_g"), sky = n == "sky";
        var type = normal ? TextureImporterType.NormalMap : TextureImporterType.Default; var shape = sky ? TextureImporterShape.TextureCube : TextureImporterShape.Texture2D;
        bool same = t.textureType == type && t.textureShape == shape && t.sRGBTexture == !(normal || data) && t.maxTextureSize == 2048;
        t.textureType = type; t.textureShape = shape; if (sky) t.generateCubemap = TextureImporterGenerateCubemap.Cylindrical;
        t.sRGBTexture = !(normal || data); t.maxTextureSize = 2048; t.mipmapEnabled = true; t.streamingMipmaps = false;
        t.alphaIsTransparency = glow; t.anisoLevel = glow || sky ? 1 : 8; t.wrapMode = glow || n.EndsWith("_k") || sky ? TextureWrapMode.Clamp : TextureWrapMode.Repeat;
        t.textureCompression = glow || sky ? TextureImporterCompression.Uncompressed : TextureImporterCompression.CompressedHQ;
        return same;
    }
}
