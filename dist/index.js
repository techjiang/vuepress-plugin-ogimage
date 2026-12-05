// src/index.ts
import fs3 from "fs";
import os from "os";
import path3 from "path";

// src/render.ts
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import pngjs from "pngjs";
import jpeg from "jpeg-js";

// src/utils.ts
import fs from "fs";
import path from "path";
import crypto from "crypto";
function joinURL(...parts) {
  const segments = parts.filter((p) => p !== "");
  if (segments.length === 0) return "";
  const first = segments[0].replace(/\/+$/, "");
  const rest = segments.slice(1).map((p) => p.replace(/^\/+|\/+$/g, "")).filter((p) => p !== "");
  return [first, ...rest].join("/");
}
function normalizeHostname(hostname) {
  let host = hostname.trim();
  if (!/^https?:\/\//i.test(host)) host = `https://${host}`;
  if (host.startsWith("http://")) {
    console.warn("[plugin-ogimage] \u26A0\uFE0F hostname \u4E3A http \u534F\u8BAE\uFF0C\u5DF2\u81EA\u52A8\u5347\u7EA7\u4E3A https\uFF08og:image \u5FC5\u987B\u662F\u7EDD\u5BF9 HTTPS \u8DEF\u5F84\uFF09");
    host = host.replace(/^http:\/\//i, "https://");
  }
  return host.replace(/\/+$/, "");
}
function shortHash(input, length = 8) {
  return crypto.createHash("sha1").update(input).digest("hex").slice(0, length);
}
function sha1(input) {
  return crypto.createHash("sha1").update(input).digest("hex");
}
function isFullWidth(ch) {
  const code = ch.codePointAt(0) ?? 0;
  return code >= 11904 && code <= 40959 || // 中日韩部首与统一表意文字
  code >= 63744 && code <= 64255 || // CJK 兼容表意文字
  code >= 65280 && code <= 65519 || // 全角标点与全角字符
  code >= 12288 && code <= 12351;
}
function wrapText(text, fontSize, maxWidth, maxLines) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const lines = [];
  let line = "";
  let width = 0;
  const ellipsis = "\u2026";
  const ellipsisWidth = fontSize * 0.55;
  for (const ch of clean) {
    const w = isFullWidth(ch) ? fontSize : fontSize * 0.55;
    const isLastLine = lines.length === maxLines - 1;
    const budget = isLastLine ? maxWidth - ellipsisWidth : maxWidth;
    if (width + w > budget && line !== "") {
      if (isLastLine) {
        return [...lines, `${line}${ellipsis}`];
      }
      lines.push(line);
      line = "";
      width = 0;
    }
    line += ch;
    width += w;
  }
  if (line !== "") lines.push(line);
  return lines.length > maxLines ? [...lines.slice(0, maxLines - 1), ellipsis] : lines;
}
function joinLines(lines) {
  return lines.join("\n");
}
var DEFAULT_FONT_SIZE = { title: 64, description: 26, meta: 24 };
function resolveFontSize(input) {
  if (typeof input === "number") return { ...DEFAULT_FONT_SIZE, title: input };
  if (input && typeof input === "object") return { ...DEFAULT_FONT_SIZE, ...input };
  return { ...DEFAULT_FONT_SIZE };
}
function resolveOptions(userOptions = {}) {
  return {
    width: userOptions.width ?? 1200,
    height: userOptions.height ?? 630,
    template: userOptions.template ?? null,
    backgroundColor: userOptions.backgroundColor ?? "#0f172a",
    foreground: userOptions.foreground ?? "#ffffff",
    fontFamily: userOptions.fontFamily ?? ["Noto Sans SC", "sans-serif"],
    fontSize: resolveFontSize(userOptions.fontSize),
    logo: userOptions.logo ?? "",
    siteName: userOptions.siteName ?? "",
    outputDir: userOptions.outputDir ?? "ogimage",
    format: userOptions.format ?? "png",
    quality: Math.min(100, Math.max(0, userOptions.quality ?? 90)),
    hostname: userOptions.hostname ? normalizeHostname(userOptions.hostname) : "",
    fonts: userOptions.fonts ?? [],
    fontPath: userOptions.fontPath ?? "",
    maxTitleLines: userOptions.maxTitleLines ?? 3,
    cache: userOptions.cache ?? true,
    manifest: userOptions.manifest ?? false,
    injectBasicMeta: userOptions.injectBasicMeta ?? false,
    preset: userOptions.preset ?? "modern",
    background: userOptions.background ?? "",
    accent: userOptions.accent ?? "#38bdf8"
  };
}
async function resolveLogo(logo) {
  if (!logo) return "";
  try {
    if (logo.startsWith("data:")) return logo;
    let buf;
    if (/^https?:\/\//i.test(logo)) {
      const res = await fetch(logo);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      buf = Buffer.from(await res.arrayBuffer());
    } else {
      buf = await fs.promises.readFile(logo);
    }
    const ext = path.extname(logo).toLowerCase().replace(".", "");
    const mime = ext === "svg" ? "image/svg+xml" : `image/${ext || "png"}`;
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch (err) {
    console.warn(`[plugin-ogimage] \u26A0\uFE0F Logo \u52A0\u8F7D\u5931\u8D25\uFF08\u5DF2\u8DF3\u8FC7 logo \u6E32\u67D3\uFF09\uFF1A${logo} \u2014 ${err.message}`);
    return "";
  }
}
var DEFAULT_FONT_URLS = [
  "https://cdn.jsdelivr.net/gh/googlefonts/noto-cjk@main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf",
  "https://raw.githubusercontent.com/googlefonts/noto-cjk/main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf"
];
async function loadFonts(options, cacheDir) {
  const fonts = [];
  const fallbackName = options.fontFamily[0] || "sans-serif";
  for (const item of options.fonts) {
    if (item.data) {
      fonts.push({
        name: item.name ?? fallbackName,
        data: item.data,
        weight: item.weight ?? 400,
        style: item.style ?? "normal"
      });
    } else if (item.path) {
      fonts.push({
        name: item.name ?? fallbackName,
        data: await fs.promises.readFile(item.path),
        weight: item.weight ?? 400,
        style: item.style ?? "normal"
      });
    }
  }
  if (fonts.length > 0) return fonts;
  if (options.fontPath) {
    fonts.push({
      name: fallbackName,
      data: await fs.promises.readFile(options.fontPath),
      weight: 400,
      style: "normal"
    });
    return fonts;
  }
  const cacheFile = path.join(cacheDir, "NotoSansCJKsc-Regular.otf");
  try {
    if (fs.existsSync(cacheFile)) {
      fonts.push({ name: fallbackName, data: fs.readFileSync(cacheFile), weight: 400, style: "normal" });
      return fonts;
    }
    let data = null;
    for (const url of DEFAULT_FONT_URLS) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        data = Buffer.from(await res.arrayBuffer());
        break;
      } catch {
      }
    }
    if (!data) throw new Error("\u6240\u6709\u9ED8\u8BA4\u5B57\u4F53\u4E0B\u8F7D\u5730\u5740\u5747\u4E0D\u53EF\u8FBE");
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(cacheFile, data);
    fonts.push({ name: fallbackName, data, weight: 400, style: "normal" });
  } catch (err) {
    console.warn(
      `[plugin-ogimage] \u26A0\uFE0F \u672A\u80FD\u52A0\u8F7D\u5B57\u4F53\uFF1A${err.message}
[plugin-ogimage]    satori \u6E32\u67D3\u5FC5\u987B\u663E\u5F0F\u63D0\u4F9B\u5B57\u4F53\u6587\u4EF6\uFF08\u4E0D\u8BFB\u53D6\u7CFB\u7EDF\u5B57\u4F53\uFF09\uFF0C\u8BF7\u5728\u63D2\u4EF6\u9009\u9879\u4E2D\u901A\u8FC7 fonts / fontPath \u6307\u5B9A\u672C\u5730\u5B57\u4F53\u3002`
    );
  }
  return fonts;
}
async function computeFontDigest(options) {
  const parts = [];
  for (const item of options.fonts) {
    if (item.data) {
      const buf = Buffer.isBuffer(item.data) ? item.data : Buffer.from(item.data);
      parts.push(`data:${sha1(buf.toString("base64"))}`);
    } else if (item.path) {
      parts.push(await statFingerprint(item.path));
    }
  }
  if (options.fontPath) parts.push(await statFingerprint(options.fontPath));
  if (parts.length === 0) parts.push("default-font");
  return shortHash(parts.join("|"), 16);
}
async function statFingerprint(file) {
  try {
    const st = await fs.promises.stat(file);
    return `path:${file}:${st.size}:${st.mtimeMs}`;
  } catch {
    return `path:${file}:missing`;
  }
}

// src/render.ts
function withAlpha(hex, alpha) {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? `${hex}${alpha}` : hex;
}
var defaultTemplate = (ctx) => {
  const { width, height, fontSize, foreground, accent, preset } = ctx;
  const padding = Math.round(Math.min(width, height) * 0.078);
  const titleLines = wrapText(ctx.title, fontSize.title, width - padding * 2 - (preset === "modern" ? 20 : 0), ctx.maxTitleLines);
  const descriptionLines = wrapText(ctx.description, fontSize.description, width - padding * 2, 2);
  const metaText = [ctx.author, ctx.date].filter(Boolean).join(" \xB7 ");
  const rootStyle = {
    display: "flex",
    width: "100%",
    height: "100%",
    boxSizing: "border-box",
    flexDirection: "column",
    justifyContent: "space-between",
    padding: `${padding}px`,
    backgroundColor: ctx.backgroundColor,
    color: foreground,
    fontFamily: ctx.fontFamily.join(", "),
    position: "relative",
    overflow: "hidden"
  };
  if (ctx.background) rootStyle.background = ctx.background;
  const children = [];
  if (preset === "modern") {
    children.push(
      {
        type: "div",
        props: {
          style: {
            display: "flex",
            position: "absolute",
            top: Math.round(height * -0.18),
            right: Math.round(width * -0.1),
            width: Math.round(width * 0.42),
            height: Math.round(width * 0.42),
            borderRadius: "50%",
            background: `radial-gradient(circle, ${withAlpha(accent, "55")} 0%, transparent 68%)`
          },
          children: ""
        }
      },
      {
        type: "div",
        props: {
          style: {
            display: "flex",
            position: "absolute",
            bottom: Math.round(height * -0.24),
            left: Math.round(width * -0.08),
            width: Math.round(width * 0.36),
            height: Math.round(width * 0.36),
            borderRadius: "50%",
            background: `radial-gradient(circle, ${withAlpha(accent, "3a")} 0%, transparent 66%)`
          },
          children: ""
        }
      }
    );
    children.push({
      type: "div",
      props: {
        style: {
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: "100%",
          height: "100%"
        },
        children: buildModernBody(ctx, {
          titleLines,
          descriptionLines,
          metaText,
          padding
        })
      }
    });
  } else {
    children.push(buildMinimalBody(ctx, { titleLines, descriptionLines, metaText, padding, width }));
  }
  return { type: "div", props: { style: rootStyle, children } };
};
function buildModernBody(ctx, parts) {
  const { fontSize, accent, foreground } = ctx;
  const headerChildren = [
    {
      type: "div",
      props: {
        style: { display: "flex", fontSize: fontSize.meta, opacity: 0.85 },
        children: ctx.siteName
      }
    }
  ];
  if (ctx.logo) {
    headerChildren.unshift({
      type: "img",
      props: {
        src: ctx.logo,
        width: Math.round(fontSize.meta * 1.6),
        height: Math.round(fontSize.meta * 1.6),
        style: { objectFit: "contain" }
      }
    });
  }
  const mainChildren = [
    {
      type: "div",
      props: {
        style: {
          display: "flex",
          width: Math.max(6, Math.round(fontSize.title * 0.09)),
          borderRadius: "999px",
          background: `linear-gradient(180deg, ${accent} 0%, ${withAlpha(accent, "22")} 100%)`
        },
        children: ""
      }
    },
    {
      type: "div",
      props: {
        style: {
          display: "flex",
          flexDirection: "column",
          gap: Math.round(fontSize.title * 0.22)
        },
        children: [
          {
            type: "div",
            props: {
              style: {
                display: "flex",
                fontSize: fontSize.title,
                fontWeight: 700,
                lineHeight: 1.22,
                whiteSpace: "pre-wrap",
                lineClamp: ctx.maxTitleLines
              },
              children: joinLines(parts.titleLines) || ctx.title
            }
          },
          ...parts.descriptionLines.length > 0 ? [
            {
              type: "div",
              props: {
                style: {
                  display: "flex",
                  fontSize: fontSize.description,
                  opacity: 0.72,
                  lineHeight: 1.5,
                  whiteSpace: "pre-wrap",
                  lineClamp: 2
                },
                children: joinLines(parts.descriptionLines)
              }
            }
          ] : []
        ]
      }
    }
  ];
  const footerChildren = [
    {
      type: "div",
      props: {
        style: {
          display: "flex",
          fontSize: fontSize.meta,
          color: accent,
          padding: `${Math.round(fontSize.meta * 0.32)}px ${Math.round(fontSize.meta * 0.85)}px`,
          border: `1px solid ${withAlpha(accent, "66")}`,
          borderRadius: "999px",
          backgroundColor: withAlpha(accent, "14")
        },
        children: parts.metaText || ctx.siteName
      }
    }
  ];
  if (ctx.siteName && parts.metaText) {
    footerChildren.push({
      type: "div",
      props: {
        style: { display: "flex", fontSize: fontSize.meta, opacity: 0.65 },
        children: ctx.siteName
      }
    });
  }
  return [
    {
      type: "div",
      props: {
        style: { display: "flex", alignItems: "center", gap: Math.round(fontSize.meta * 0.5) },
        children: headerChildren
      }
    },
    {
      type: "div",
      props: {
        style: {
          display: "flex",
          gap: Math.round(fontSize.title * 0.28),
          width: "100%"
        },
        children: mainChildren
      }
    },
    {
      type: "div",
      props: {
        style: {
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: Math.round(fontSize.meta * 0.5)
        },
        children: footerChildren
      }
    }
  ];
}
function buildMinimalBody(ctx, parts) {
  const { fontSize, accent } = ctx;
  const headerChildren = [
    {
      type: "div",
      props: {
        style: { display: "flex", fontSize: fontSize.meta, opacity: 0.85 },
        children: ctx.siteName
      }
    }
  ];
  if (ctx.logo) {
    headerChildren.unshift({
      type: "img",
      props: {
        src: ctx.logo,
        width: Math.round(fontSize.meta * 1.5),
        height: Math.round(fontSize.meta * 1.5),
        style: { objectFit: "contain" }
      }
    });
  }
  return {
    type: "div",
    props: {
      style: {
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        width: "100%",
        height: "100%"
      },
      children: [
        {
          type: "div",
          props: {
            style: { display: "flex", alignItems: "center", gap: Math.round(fontSize.meta * 0.5) },
            children: headerChildren
          }
        },
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              flexDirection: "column",
              gap: Math.round(fontSize.title * 0.24)
            },
            children: [
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    fontSize: fontSize.title,
                    fontWeight: 700,
                    lineHeight: 1.24,
                    whiteSpace: "pre-wrap",
                    lineClamp: ctx.maxTitleLines
                  },
                  children: joinLines(parts.titleLines) || ctx.title
                }
              },
              ...parts.descriptionLines.length > 0 ? [
                {
                  type: "div",
                  props: {
                    style: {
                      display: "flex",
                      fontSize: fontSize.description,
                      opacity: 0.7,
                      lineHeight: 1.5,
                      whiteSpace: "pre-wrap",
                      lineClamp: 2
                    },
                    children: joinLines(parts.descriptionLines)
                  }
                }
              ] : [],
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    width: Math.round(parts.width * 0.12),
                    height: Math.max(4, Math.round(fontSize.meta * 0.2)),
                    background: accent,
                    borderRadius: "999px",
                    opacity: 0.85
                  },
                  children: ""
                }
              }
            ]
          }
        },
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              fontSize: fontSize.meta,
              opacity: 0.8
            },
            children: [
              {
                type: "div",
                props: { style: { display: "flex" }, children: parts.metaText || ctx.siteName }
              },
              {
                type: "div",
                props: { style: { display: "flex" }, children: ctx.siteName }
              }
            ].filter((child) => child.props.children !== "")
          }
        }
      ]
    }
  };
}
async function renderOGImage(ctx, options, fonts) {
  const template = options.template ?? defaultTemplate;
  const element = await template(ctx);
  const svg = await satori(element, {
    width: options.width,
    height: options.height,
    fonts
  });
  return rasterize(svg, options);
}
function rasterize(svg, options) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "original" }
  });
  const pngBuffer = resvg.render().asPng();
  if (options.format === "png") {
    return Buffer.from(pngBuffer);
  }
  const png = pngjs.PNG.sync.read(Buffer.from(pngBuffer));
  const encoded = jpeg.encode(
    { data: png.data, width: png.width, height: png.height },
    options.quality
  );
  return Buffer.from(encoded.data);
}

// src/cache.ts
import fs2 from "fs";
import path2 from "path";
var CACHE_VERSION = 1;
function emptyCache() {
  return { version: CACHE_VERSION, entries: {} };
}
function loadCache(cacheFile) {
  try {
    if (!fs2.existsSync(cacheFile)) return emptyCache();
    const data = JSON.parse(fs2.readFileSync(cacheFile, "utf-8"));
    if (data?.version !== CACHE_VERSION || typeof data.entries !== "object") {
      return emptyCache();
    }
    return data;
  } catch {
    return emptyCache();
  }
}
function saveCache(cacheFile, data) {
  try {
    fs2.mkdirSync(path2.dirname(cacheFile), { recursive: true });
    fs2.writeFileSync(cacheFile, JSON.stringify(data, null, 2), "utf-8");
  } catch (err) {
    console.warn(`[plugin-ogimage] \u26A0\uFE0F \u7F13\u5B58\u6587\u4EF6\u5199\u5165\u5931\u8D25\uFF1A${err.message}`);
  }
}

// src/index.ts
var PLUGIN_NAME = "vuepress-plugin-ogimage";
var LOG = `[${PLUGIN_NAME}]`;
var YELLOW = "\x1B[33m";
var RED = "\x1B[31m";
var RESET = "\x1B[0m";
var ogimagePlugin = (userOptions = {}) => {
  const options = resolveOptions(userOptions);
  let fontsPromise = null;
  const getFonts = (app) => {
    const cacheDir = path3.join(app.dir.cache(), "plugin-ogimage");
    fontsPromise ??= loadFonts(options, cacheDir);
    return fontsPromise;
  };
  return {
    name: PLUGIN_NAME,
    extendsPage(page, app) {
      injectMeta(page, app, options);
    },
    /** 首次构建（build / dev 启动）后批量生成图片 */
    onInitialized(app) {
      return generateAll(app, options, getFonts);
    },
    /**
     * dev 模式下页面增删改的即时响应（watcher 触发）：
     * - create / update：仅重新处理该页（缓存指纹未变则直接复用）；
     * - delete：清理对应的输出文件与缓存条目。
     */
    async onPageUpdated(app, type, newPage, oldPage) {
      if (type === "delete" && oldPage) {
        await cleanupPage(app, options, oldPage);
        return;
      }
      if ((type === "create" || type === "update") && newPage) {
        await regeneratePage(app, options, newPage, getFonts);
      }
    }
  };
};
var index_default = ogimagePlugin;
var SLUG_SAFE = /[^a-zA-Z0-9_-]+/g;
function slugify(filePathRelative) {
  const base = filePathRelative.replace(/\.[^.]+$/, "");
  const slug = base.split(/[/\\]/).join("-").replace(SLUG_SAFE, "-").replace(/^-+|-+$/g, "");
  return slug || "og";
}
function formatDate(input) {
  if (input instanceof Date && !Number.isNaN(input.getTime())) {
    return input.toISOString().slice(0, 10);
  }
  if (typeof input === "string" && input.trim()) {
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
  }
  return "";
}
function parseOverrides(value) {
  if (value === false) return { disabled: true, overrides: {} };
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const o = value;
    return {
      disabled: false,
      overrides: {
        backgroundColor: typeof o.backgroundColor === "string" ? o.backgroundColor : void 0,
        background: typeof o.background === "string" ? o.background : void 0,
        foreground: typeof o.foreground === "string" ? o.foreground : void 0,
        accent: typeof o.accent === "string" ? o.accent : void 0,
        maxTitleLines: typeof o.maxTitleLines === "number" && o.maxTitleLines > 0 ? Math.floor(o.maxTitleLines) : void 0
      }
    };
  }
  return { disabled: false, overrides: {} };
}
function resolvePageTarget(page, app, options) {
  const fm = page.frontmatter;
  const title = String(fm.title ?? page.title ?? "").trim();
  const description = typeof fm.description === "string" ? fm.description.trim() : "";
  const author = typeof fm.author === "string" ? fm.author.trim() : "";
  const date = formatDate(fm.date) || (page.date ? String(page.date) : "");
  const fmImage = typeof fm.image === "string" ? fm.image.trim() : "";
  const base = app.siteData.base || "/";
  const { disabled, overrides } = parseOverrides(fm.ogimage);
  if (disabled) {
    return {
      kind: "disabled",
      filename: "",
      url: "",
      title,
      description,
      author,
      date,
      backgroundColor: options.backgroundColor,
      background: options.background,
      foreground: options.foreground,
      accent: options.accent,
      maxTitleLines: options.maxTitleLines
    };
  }
  if (!page.filePathRelative) {
    return {
      kind: "skip",
      filename: "",
      url: "",
      title,
      description,
      author,
      date,
      backgroundColor: options.backgroundColor,
      background: options.background,
      foreground: options.foreground,
      accent: options.accent,
      maxTitleLines: options.maxTitleLines
    };
  }
  if (fmImage) {
    const url2 = /^https?:\/\//i.test(fmImage) ? fmImage : options.hostname ? joinURL(options.hostname, base, fmImage) : joinURL(base, fmImage);
    return {
      kind: "userimage",
      filename: "",
      url: url2,
      title,
      description,
      author,
      date,
      backgroundColor: options.backgroundColor,
      background: options.background,
      foreground: options.foreground,
      accent: options.accent,
      maxTitleLines: options.maxTitleLines
    };
  }
  if (!title) {
    return {
      kind: "no-title",
      filename: "",
      url: "",
      title: "",
      description,
      author,
      date,
      backgroundColor: options.backgroundColor,
      background: options.background,
      foreground: options.foreground,
      accent: options.accent,
      maxTitleLines: options.maxTitleLines
    };
  }
  const ext = options.format === "jpeg" ? "jpg" : "png";
  const filename = `${slugify(page.filePathRelative)}-${shortHash(page.filePathRelative)}.${ext}`;
  const url = options.hostname ? joinURL(options.hostname, base, options.outputDir, filename) : joinURL(base, options.outputDir, filename);
  return {
    kind: "generate",
    filename,
    url,
    title,
    description,
    author,
    date,
    backgroundColor: overrides.backgroundColor ?? options.backgroundColor,
    background: overrides.background ?? options.background,
    foreground: overrides.foreground ?? options.foreground,
    accent: overrides.accent ?? options.accent,
    maxTitleLines: overrides.maxTitleLines ?? options.maxTitleLines
  };
}
function hasMeta(head, attr, key) {
  return head.some((tag) => tag[0] === "meta" && tag[1]?.[attr] === key);
}
function injectMeta(page, app, options) {
  const target = resolvePageTarget(page, app, options);
  if (target.kind !== "generate" && target.kind !== "userimage") return;
  if (!target.url) return;
  const fm = page.frontmatter;
  const base = app.siteData.base || "/";
  const managedProps = ["og:image", "og:image:width", "og:image:height", "og:image:alt"];
  const isManaged = (tag) => tag[0] === "meta" && (managedProps.includes(String(tag[1]?.property)) || tag[1]?.name === "twitter:image");
  const head = (fm.head ?? []).filter((tag) => !isManaged(tag));
  head.push(
    ["meta", { property: "og:image", content: target.url }],
    ["meta", { name: "twitter:image", content: target.url }],
    ["meta", { property: "og:image:width", content: String(options.width) }],
    ["meta", { property: "og:image:height", content: String(options.height) }]
  );
  if (target.title) {
    head.push(["meta", { property: "og:image:alt", content: target.title }]);
  }
  const hasCard = head.some((tag) => tag[0] === "meta" && tag[1]?.name === "twitter:card");
  if (!hasCard) {
    head.push(["meta", { name: "twitter:card", content: "summary_large_image" }]);
  }
  if (options.injectBasicMeta && target.title) {
    const pageUrl = options.hostname ? joinURL(options.hostname, base, page.path) : joinURL(base, page.path);
    const description = target.description || app.siteData.description || "";
    if (!hasMeta(head, "property", "og:title")) {
      head.push(["meta", { property: "og:title", content: target.title }]);
    }
    if (!hasMeta(head, "property", "og:type")) {
      head.push(["meta", { property: "og:type", content: "article" }]);
    }
    if (!hasMeta(head, "property", "og:url")) {
      head.push(["meta", { property: "og:url", content: pageUrl }]);
    }
    if (!hasMeta(head, "property", "og:description") && description) {
      head.push(["meta", { property: "og:description", content: description }]);
    }
    if (!hasMeta(head, "name", "twitter:title")) {
      head.push(["meta", { name: "twitter:title", content: target.title }]);
    }
    if (!hasMeta(head, "name", "twitter:description") && description) {
      head.push(["meta", { name: "twitter:description", content: description }]);
    }
  }
  fm.head = head;
}
async function createRuntime(app, options, getFonts) {
  const outputAbs = path3.isAbsolute(options.outputDir) ? options.outputDir : path3.join(app.dir.public(), options.outputDir);
  const cacheDir = path3.join(app.dir.cache(), "plugin-ogimage");
  const cacheFile = path3.join(cacheDir, "cache.json");
  const fonts = await getFonts(app);
  if (fonts.length === 0) {
    console.error(`${LOG} \u274C \u65E0\u53EF\u7528\u5B57\u4F53\uFF0C\u672C\u6B21\u8DF3\u8FC7 OG \u56FE\u751F\u6210`);
    return null;
  }
  const logo = await resolveLogo(options.logo);
  const siteName = options.siteName || app.siteData.title || "";
  const fontDigestValue = await computeFontDigest(options);
  const optionsDigest = shortHash(
    JSON.stringify({
      width: options.width,
      height: options.height,
      backgroundColor: options.backgroundColor,
      background: options.background,
      foreground: options.foreground,
      accent: options.accent,
      preset: options.preset,
      fontFamily: options.fontFamily,
      fontSize: options.fontSize,
      format: options.format,
      quality: options.quality,
      siteName,
      template: options.template ? sha1(String(options.template)) : "default",
      logo: logo ? sha1(logo) : "",
      font: fontDigestValue
    })
  );
  return { fonts, logo, siteName, optionsDigest, outputAbs, cacheFile };
}
function computeHash(target, optionsDigest) {
  return sha1(
    JSON.stringify([
      target.title,
      target.description,
      target.author,
      target.date,
      target.backgroundColor,
      target.background,
      target.foreground,
      target.accent,
      target.maxTitleLines,
      optionsDigest
    ])
  );
}
function buildContext(target, runtime, options) {
  return {
    title: target.title,
    description: target.description,
    author: target.author,
    date: target.date,
    siteName: runtime.siteName,
    logo: runtime.logo,
    width: options.width,
    height: options.height,
    backgroundColor: target.backgroundColor,
    background: target.background,
    foreground: target.foreground,
    accent: target.accent,
    preset: options.preset,
    fontFamily: options.fontFamily,
    fontSize: options.fontSize,
    maxTitleLines: target.maxTitleLines
  };
}
function loadManifest(outputAbs) {
  try {
    const file = path3.join(outputAbs, "manifest.json");
    if (fs3.existsSync(file)) {
      return JSON.parse(fs3.readFileSync(file, "utf-8"));
    }
  } catch {
  }
  return { generatedAt: "", count: 0, images: [] };
}
function toManifestImage(page, target, options) {
  return {
    path: page.path,
    title: target.title,
    file: target.filename,
    url: target.url,
    width: options.width,
    height: options.height
  };
}
async function saveManifest(outputAbs, images) {
  const manifest = {
    generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    count: images.length,
    images: [...images].sort((a, b) => a.path.localeCompare(b.path))
  };
  try {
    await fs3.promises.writeFile(
      path3.join(outputAbs, "manifest.json"),
      JSON.stringify(manifest, null, 2),
      "utf-8"
    );
  } catch (err) {
    console.warn(`${YELLOW}${LOG} \u26A0\uFE0F manifest.json \u5199\u5165\u5931\u8D25\uFF1A${err.message}${RESET}`);
  }
}
async function upsertManifest(outputAbs, entry) {
  const images = loadManifest(outputAbs).images.filter((img) => img.path !== entry.path);
  images.push(entry);
  await saveManifest(outputAbs, images);
}
async function removeFromManifest(outputAbs, pagePath) {
  const images = loadManifest(outputAbs).images;
  if (!images.some((img) => img.path === pagePath)) return;
  await saveManifest(outputAbs, images.filter((img) => img.path !== pagePath));
}
async function generateOne(page, target, runtime, options, cache) {
  const key = page.filePathRelative;
  const hash = computeHash(target, runtime.optionsDigest);
  const outFile = path3.join(runtime.outputAbs, target.filename);
  const prev = cache.entries[key];
  if (prev && prev.hash === hash && prev.file === target.filename && fs3.existsSync(outFile)) {
    return "cached";
  }
  try {
    const buffer = await renderOGImage(buildContext(target, runtime, options), options, runtime.fonts);
    await fs3.promises.writeFile(outFile, buffer);
    cache.entries[key] = { hash, file: target.filename };
    return "generated";
  } catch (err) {
    console.error(
      `${RED}${LOG} \u274C OG \u56FE\u751F\u6210\u5931\u8D25\uFF1A${page.filePathRelative} \u2014 ${err.message}${RESET}`
    );
    return "failed";
  }
}
async function regeneratePage(app, options, page, getFonts) {
  const target = resolvePageTarget(page, app, options);
  if (target.kind !== "generate") return;
  const runtime = await createRuntime(app, options, getFonts);
  if (!runtime) return;
  const cache = options.cache ? loadCache(runtime.cacheFile) : { version: CACHE_VERSION, entries: {} };
  const status = await generateOne(page, target, runtime, options, cache);
  if (status === "generated") {
    if (options.cache) saveCache(runtime.cacheFile, cache);
    if (options.manifest) {
      await upsertManifest(runtime.outputAbs, toManifestImage(page, target, options));
    }
    console.log(`${LOG} \u2705 \u5DF2\u66F4\u65B0 OG \u5206\u4EAB\u56FE\uFF1A${target.filename}`);
  }
}
async function cleanupPage(app, options, oldPage) {
  if (!oldPage.filePathRelative) return;
  const target = resolvePageTarget(oldPage, app, options);
  if (target.kind !== "generate" && target.kind !== "disabled") return;
  const outputAbs = path3.isAbsolute(options.outputDir) ? options.outputDir : path3.join(app.dir.public(), options.outputDir);
  const cacheFile = path3.join(app.dir.cache(), "plugin-ogimage", "cache.json");
  if (target.filename) {
    try {
      await fs3.promises.rm(path3.join(outputAbs, target.filename), { force: true });
    } catch {
    }
  }
  if (options.manifest) {
    await removeFromManifest(outputAbs, oldPage.path);
  }
  if (options.cache) {
    const cache = loadCache(cacheFile);
    const key = oldPage.filePathRelative;
    if (cache.entries[key]) {
      delete cache.entries[key];
      saveCache(cacheFile, cache);
    }
  }
}
async function generateAll(app, options, getFonts) {
  const runtime = await createRuntime(app, options, getFonts);
  if (!runtime) return;
  const targets = [];
  const noTitlePages = [];
  let skippedImage = 0;
  let disabledCount = 0;
  for (const page of app.pages) {
    const target = resolvePageTarget(page, app, options);
    if (target.kind === "skip") continue;
    if (target.kind === "userimage") {
      skippedImage++;
      continue;
    }
    if (target.kind === "disabled") {
      disabledCount++;
      continue;
    }
    if (target.kind === "no-title") {
      noTitlePages.push(page.filePathRelative ?? page.path);
      continue;
    }
    targets.push({ page, target });
  }
  for (const file of noTitlePages) {
    console.warn(`${YELLOW}${LOG} \u26A0\uFE0F \u9875\u9762\u7F3A\u5C11 title\uFF0C\u65E0\u6CD5\u751F\u6210 OG \u5206\u4EAB\u56FE\uFF1A${file}${RESET}`);
  }
  const cache = options.cache ? loadCache(runtime.cacheFile) : { version: CACHE_VERSION, entries: {} };
  fs3.mkdirSync(runtime.outputAbs, { recursive: true });
  let generated = 0;
  let cachedCount = 0;
  let failed = 0;
  let cursor = 0;
  const manifestImages = [];
  const concurrency = Math.min(8, Math.max(1, os.availableParallelism?.() ?? 4));
  const worker = async () => {
    while (cursor < targets.length) {
      const { page, target } = targets[cursor++];
      const status = await generateOne(page, target, runtime, options, cache);
      if (status === "generated") generated++;
      else if (status === "cached") cachedCount++;
      else failed++;
      if (options.manifest && status !== "failed") {
        manifestImages.push(toManifestImage(page, target, options));
      }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  if (options.cache) saveCache(runtime.cacheFile, cache);
  if (options.manifest) await saveManifest(runtime.outputAbs, manifestImages);
  console.log(
    `${LOG} \u2705 OG \u5206\u4EAB\u56FE\u5904\u7406\u5B8C\u6210\uFF1A\u65B0\u751F\u6210 ${generated} \u5F20\uFF0C\u7F13\u5B58\u590D\u7528 ${cachedCount} \u5F20\uFF0C\u8DF3\u8FC7 ${skippedImage} \u5F20\uFF08frontmatter \u5DF2\u63D0\u4F9B image\uFF09\uFF0C\u7981\u7528 ${disabledCount} \u4E2A\uFF0C\u65E0\u6807\u9898 ${noTitlePages.length} \u4E2A` + (failed > 0 ? `\uFF0C\u5931\u8D25 ${failed} \u5F20` : "")
  );
  if (!options.hostname) {
    console.warn(
      `${YELLOW}${LOG} \u26A0\uFE0F \u672A\u914D\u7F6E hostname\uFF0Cog:image \u5C06\u662F\u76F8\u5BF9\u8DEF\u5F84\uFF1B\u793E\u4EA4\u5E73\u53F0\u8981\u6C42\u7EDD\u5BF9 HTTPS \u5730\u5740\uFF0C\u5EFA\u8BAE\u5728\u63D2\u4EF6\u9009\u9879\u4E2D\u914D\u7F6E hostname${RESET}`
    );
  }
}
export {
  PLUGIN_NAME,
  index_default as default,
  defaultTemplate,
  joinLines,
  joinURL,
  normalizeHostname,
  ogimagePlugin,
  renderOGImage,
  wrapText
};
//# sourceMappingURL=index.js.map