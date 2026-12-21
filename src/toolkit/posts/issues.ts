function newIssue(title: string, body: string) {
  const url = new URL("https://github.com/lghosth/myblog/issues/new");
  url.search = new URLSearchParams({ title, body }).toString();
  return url.href;
}

export function friendIssue() {
  return newIssue(
    "友链申请：",
    [
      "站点名称：",
      "网址：",
      "简介：",
      "作者：",
      "头像网址：",
      "友链页面：",
      "主题色（可选）：",
      "站点预览图（可选）：",
    ].join("\n"),
  );
}

export function correctionIssue(title: string, permalink: string) {
  return newIssue(
    "文章纠错：" + title,
    [permalink, "", "相关段落或原文：", "", "问题描述：", "", "修改建议或参考资料："].join("\n"),
  );
}
