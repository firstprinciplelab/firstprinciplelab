// app/Http/Controllers/Docs/ExampleController.js

export default class ExampleController {
  async show(req, res) {
    return res.docs(
      'docs.example',
      {
        docsVersion: '1.x',
        docsBase: '/docs/1.x',
        docsSearchUrl: '/docs/search',
        docsAssetVersion: '5',
        previousTitle: 'Introduction',
        previousUrl: '/docs/1.x/introduction',
        nextTitle: 'Installation',
        nextUrl: '/docs/1.x/installation',
      },
      {
        layout: 'layouts.docs',
        toc: true,
        tocDepth: 3,
        components: true,
      },
    );
  }
}
