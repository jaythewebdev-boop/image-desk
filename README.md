# Image Desk

A responsive, browser-based image metadata cleaner. JPEG, PNG and WebP files are processed locally. No backend, accounts, analytics or image uploads are required.

## Use

Choose images, drag them onto the upload area, or paste image files. Click **Clean images** to process the queue. Select **View results** to see which files passed the metadata rescan. Use the eye button to inspect detected metadata, download an individual image, or download the ready files together as a ZIP. Files are limited to 100 MiB each.

The cleaner rewrites container metadata without re-encoding image data. It retains display orientation and, by default, embedded color profiles. Keep your originals. Metadata may include attribution or provenance information. Removing it does not change the origin of an image, remove pixel watermarks, or guarantee that social platforms will omit labels. Disclose AI use when required.

The inspector covers supported container metadata. A successful rescan is limited to the fields this application recognizes. Animated PNG and WebP container data is retained.

## Develop locally

Use Node.js 22.18 or newer.

```bash
npm ci
npm test
npm run dev
```

Open the local address printed by Vite.

```bash
npm run build
npm run preview
```

The production site is written to `dist/`. Serve it over HTTP. Opening its HTML directly with the file protocol may prevent JavaScript modules from loading.

## Deploy to Vercel

1. Push this project to a GitHub repository.
2. Import the repository into Vercel.
3. Deploy with the Vite preset. The included configuration uses `npm run build` and `dist`.

## Deploy to Netlify

1. Push this project to a GitHub repository.
2. Import the repository into Netlify.
3. Deploy. The included `netlify.toml` specifies the build command and publish directory.

You can also build locally and upload the contents of `dist/` using Netlify's manual deploy.

## Deploy to GitHub Pages

1. Push the project to a repository with a `main` branch.
2. In repository Settings → Pages, choose GitHub Actions as the source.
3. Run the included **Deploy to GitHub Pages** workflow from Actions, or push to `main`.

The Vite configuration uses relative asset paths so the site can run under a repository subpath.

## Scope

This website processes files explicitly selected by the user. It cannot continuously watch the Linux `Pictures/ai/originals` directory while the page is closed. The existing desktop service can continue handling that workflow separately.

The metadata parser was adapted from the supplied project. The interface, processing checks, tests and deployment setup are included here.
