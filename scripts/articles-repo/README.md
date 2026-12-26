# lina-articles

ikili.pro の記事の原稿。書く画面が自動で保存し、`published: true` の記事だけがサイトに出る。

- `articles/<slug>/index.md`: 記事。画像は同じディレクトリに置く
- `.github/workflows/publish.yml`: 公開のワークフロー。中身は [lina-blog](https://github.com/neverclear86/lina-blog) の `.github/workflows/deploy.yml` にある

この `README.md` と `.github/workflows/publish.yml` は、lina-blog の `scripts/articles-repo/setup.sh` が置く。直すときは lina-blog の側を直して、もう一度動かす。
