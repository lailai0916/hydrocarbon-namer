<div align="center">
  <h1>Organic Namer</h1>
  <p><strong>English</strong> · <a href="README.zh-Hans.md">简体中文</a></p>
  <p>
    <img src="https://img.shields.io/github/actions/workflow/status/lailai0916/hydrocarbon-namer/deploy-pages.yml?branch=main&style=flat-square" alt="deployment" />
    <img src="https://img.shields.io/github/last-commit/lailai0916/hydrocarbon-namer?style=flat-square" alt="last commit" />
    <img src="https://img.shields.io/github/languages/top/lailai0916/hydrocarbon-namer?style=flat-square" alt="top language" />
    <img src="https://img.shields.io/github/repo-size/lailai0916/hydrocarbon-namer?style=flat-square" alt="repo size" />
    <img src="https://img.shields.io/badge/code_style-prettier-ff69b4?style=flat-square" alt="code style: Prettier" />
    <img src="https://img.shields.io/github/license/lailai0916/hydrocarbon-namer?style=flat-square" alt="license" />
  </p>
</div>

## Website Introduction

An interactive web app for drawing organic molecules and generating their systematic names (IUPAC 2013). It covers all common functional groups, rings, heterocycles and stereochemistry — not just hydrocarbons.

## Website Features

✏️ **Interactive Drawing** — Draw any organic skeleton: C/O/N/S/halogen atoms, single, double and triple bonds, wedge/hash stereobonds, functional-group and ring templates.

🧪 **Systematic Naming** — Analyse each structure and generate its systematic name, with the principal functional group, parent structure, stereochemistry (E/Z, R/S, cis/trans, meso), retained/common name and a naming-basis rule trace.

↩️ **Editing Controls** — Undo, redo, and clear the current structure; keyboard shortcuts (V/C/O/N/S/F, 1/2/3, W/H, Esc, Del).

🧬 **Broad Coverage** — Alcohols, phenols, ethers, thiols, aldehydes, ketones, carboxylic acids, esters, acyl halides, amides, anhydrides, nitriles, amines, haloalkanes, nitro and sulfonic-acid compounds; cycloalkanes, arenes, fused/spiro/bridged systems and heterocycles; E/Z and R/S stereochemistry.

📚 **Example Library** — Load examples from the toolbar; edge-case fixtures are collapsed by default.

📐 **Tidy Layout** — Redraw coordinates with an undoable, stereo-checked 2D layout. If no safe layout is found, the drawing remains unchanged.

📊 **Basic Analysis** — Formula, atom and bond counts, and independent ring count are calculated separately. A naming timeout or unsupported name does not remove them.

🌐 **Bilingual Interface** — Provide complete English and Simplified Chinese interface and naming output, with English as the default. The engine follows IUPAC 2013 (alphabetical substituent order); when the high-school rule gives a different name, the panel shows it.

🎨 **Theme Support** — Follow the system theme by default, with a compact light/dark toggle.

The phane namer currently covers directly single-bonded closed loops of separate benzene, pyridine, pyrrole, furan and thiophene rings. It reads the attachment positions from the drawn bonds; four- and five-node names returned by this path are descriptive, not preferred IUPAC names. See [IUPAC Blue Book P-26](https://iupac.qmul.ac.uk/BlueBook/P2.html#26) and [P-52.2.5](https://iupac.qmul.ac.uk/BlueBook/P5.html#52205).

## Getting Started

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Drawing stereochemistry

For a solid wedge (toward you) or a dashed wedge (away from you), pick the stereogenic atom first, then its substituent. Clicking a bond itself uses its current orientation, or the more-connected endpoint if the bond has no direction yet. A planar or ambiguous layout is not assigned an R/S descriptor. Numbered stereodescriptors follow IUPAC examples such as `(2R)-butan-2-ol` and `(2Z)-but-2-ene`. The latter may additionally display `cis-but-2-ene`.

## Project Structure

```bash
hydrocarbon-namer/
├── public/                         # Favicon and shared icons
├── src/                            # Source code
│   ├── components/                 # Interface components
│   ├── engine/                     # Organic naming engine (perception, namers, stereo, CIP)
│   ├── hooks/                      # Shared React hooks
│   ├── model/                      # Molecular data model, templates and examples
│   ├── types/                      # TypeScript types
│   ├── utils/                      # Shared utilities
│   ├── App.tsx                     # Editor state and naming workflow
│   ├── i18n.tsx                    # English and Chinese interface copy
│   ├── index.css                   # Interface and drawing styles
│   └── main.tsx                    # React entry point
├── index.html                      # Application entry page
├── package-lock.json               # Dependency lock file
├── package.json                    # Dependency configuration
├── tsconfig.json                   # TypeScript configuration
└── vite.config.ts                  # Vite and Pages configuration
```

## Site Deployment

The repository ships a GitHub Actions workflow:

- Workflow file: `.github/workflows/deploy-pages.yml`
- Triggers: push to `main`, or manual dispatch
- Published artifact: `dist/`
- The workflow runs the test suite (`npm test`) before building.

On first setup, in the GitHub repository:

1. Open `Settings` → `Pages`
2. Under `Build and deployment`, set `Source` to `GitHub Actions`

The deployed URL is usually `https://<your-username>.github.io/<repo>/`. The Vite config already adapts to the repository sub-path, so there is no need to set `base` manually.

## Scope and Boundaries

The engine covers high-school and university organic nomenclature. The
following are outside the current scope (the interfaces are extensible,
and the validator reports them as unsupported rather than misnaming them):
complex cage / tricyclic+ bridged systems, natural-product macromolecules,
polymers, organometallics, P/Se/Si/B compounds, ions / salts / radicals,
axial chirality, isotope labels, full carbohydrate naming, tautomers,
macrocycles (>12 members) and pseudoasymmetric centres.

## Acknowledgements

The design borrows ideas and algorithms (all code was rewritten for this
project) from these permissively licensed open-source projects:

- [OPSIN](https://github.com/dan2097/opsin) (Apache-2.0) — IUPAC name parsing
- [RDKit](https://github.com/rdkit/rdkit) (BSD-3) — molecular perception
- [openclatura](https://github.com/karlseguin/openclatura) (MIT) — IUPAC naming core
- [nazuchem](https://github.com/karlseguin/nazuchem) (MIT/Apache-2.0) — nomenclature
- [Ketcher](https://github.com/epam/ketcher) (Apache-2.0) — structure editor UX
- [OpenChemLib](https://github.com/actelion/openchemlib) (BSD-3) — structure handling
- [smiles-drawer](https://github.com/reymond-group/smiles-drawer) (MIT) — 2D depiction
- [Kekule.js](https://github.com/partridge-tech/kekule) (MIT) — chemical data model

## License

This project's code is licensed under [MIT License](LICENSE).
