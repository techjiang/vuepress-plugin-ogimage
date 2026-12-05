---
title: 已有封面图时直接使用不再生成
description: frontmatter 提供 image 字段时，插件跳过生成并直接注入该图片
author: 科技酱
date: 2026-12-02
image: /assets/cover.png
---

# 已有封面图时跳过生成

本页 frontmatter 提供了 `image: /assets/cover.png`，插件不会为本页生成卡片图，而是直接把该图片注入 `og:image`，并补全为绝对 HTTPS 路径。
