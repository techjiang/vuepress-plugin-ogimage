这是一个**没有 title 的页面**：frontmatter 缺少 `title` 字段，也没有任何一级标题可以让 VuePress 推断标题，同时未提供 `image`。

插件会在构建日志中输出中文警告与本页的文件路径，并不为它生成分享卡片图：

```text
[vuepress-plugin-ogimage] ⚠️ 页面缺少 title，无法生成 OG 分享图：posts/no-title.md
```
