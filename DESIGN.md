---
name: NewsBit
colors:
  surface: '#fff8f3'
  surface-dim: '#e2d8d0'
  surface-bright: '#fff8f3'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#fcf2e9'
  surface-container: '#f6ece4'
  surface-container-high: '#f0e7de'
  surface-container-highest: '#eae1d8'
  on-surface: '#1f1b16'
  on-surface-variant: '#59413c'
  inverse-surface: '#34302a'
  inverse-on-surface: '#f9efe6'
  outline: '#8d706a'
  outline-variant: '#e2bfb7'
  surface-tint: '#b02e13'
  primary: '#a02207'
  on-primary: '#ffffff'
  primary-container: '#c23b1f'
  on-primary-container: '#ffe8e3'
  inverse-primary: '#ffb4a4'
  secondary: '#166963'
  on-secondary: '#ffffff'
  secondary-container: '#a3ede4'
  on-secondary-container: '#1d6e67'
  tertiary: '#6a4f00'
  on-tertiary: '#ffffff'
  tertiary-container: '#886600'
  on-tertiary-container: '#ffebc7'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#ffdad3'
  primary-fixed-dim: '#ffb4a4'
  on-primary-fixed: '#3e0500'
  on-primary-fixed-variant: '#8c1700'
  secondary-fixed: '#a6f0e7'
  secondary-fixed-dim: '#8ad4cb'
  on-secondary-fixed: '#00201d'
  on-secondary-fixed-variant: '#00504a'
  tertiary-fixed: '#ffdf9d'
  tertiary-fixed-dim: '#f0c04d'
  on-tertiary-fixed: '#251a00'
  on-tertiary-fixed-variant: '#5b4300'
  background: '#fff8f3'
  on-background: '#1f1b16'
  surface-variant: '#eae1d8'
typography:
  display-lg:
    fontFamily: Newsreader
    fontSize: 48px
    fontWeight: '700'
    lineHeight: 52px
    letterSpacing: -0.02em
  display-lg-mobile:
    fontFamily: Newsreader
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 36px
    letterSpacing: -0.01em
  headline-lg:
    fontFamily: Newsreader
    fontSize: 36px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.015em
  headline-lg-mobile:
    fontFamily: Newsreader
    fontSize: 26px
    fontWeight: '700'
    lineHeight: 30px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Newsreader
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 28px
  headline-sm:
    fontFamily: Newsreader
    fontSize: 20px
    fontWeight: '700'
    lineHeight: 24px
  body-lg:
    fontFamily: IBM Plex Sans
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
  body-md:
    fontFamily: IBM Plex Sans
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-sm:
    fontFamily: IBM Plex Sans
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  label-mono-caps:
    fontFamily: IBM Plex Sans
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.08em
  label-sm:
    fontFamily: IBM Plex Sans
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
    letterSpacing: 0.04em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  gutter: 1.5rem
  gutter-sm: 1rem
  gutter-lg: 2rem
  margin: 1.5rem
  margin-sm: 1rem
  margin-lg: 3rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style

The design system manifests an editorial, tactile aesthetic rooted in classic print broadsheet craft, radically distilled for high-velocity AI news aggregation. It bridges vintage journalistic gravitas with razor-sharp computational speed. 

The aesthetic is clean retro-editorial: unyielding flat planes, physical newsprint balance, crisp structural dividers, and zero soft blurs or atmospheric gradients. Every visual element evokes heavy ink struck firmly onto fibrous stock. The emotional register is authoritative, deliberate, and archival—designed to counter AI slop with tangible journalistic discipline.

## Colors

The palette directly models traditional printing press components:
- **Canvas / Newsprint Background (`#F4EFE6`)**: Warm cream unbleached paper tone.
- **Card Surface (`#FFFDF8`)**: High-grade off-white sheet offering crisp foreground contrast.
- **Ink / Neutral (`#1F1B16`)**: Deep carbon ink used for primary body copy, headlines, and 2px borders.
- **Muted Carbon / Metadata (`#5B5348`)**: Diluted press ink for secondary metadata, deck text, and timestamps.
- **Vermilion Red (`#C23B1F`)**: Primary editorial lead color for breaking items, interactive buttons, and critical alerts.
- **Source Teal (`#1F6F68`)**: Signifies verified sources, algorithmic confidence scores, and platform citations.
- **Mustard Yellow (`#F2C14E`)**: Active filters, pinned intelligence briefs, and saved stories.

Surfaces reject all soft glow or gradient illumination; color changes are strictly flat-fill block transitions.

## Typography

The type hierarchy contrasts the expressive, historic editorial display serif (Newsreader) with the functional precision of IBM Plex Sans:
- **Headlines (`Newsreader`)**: Set at weights 700 with optical balance, echoing newspaper headline typography. Line heights stay intentionally tight and compact to simulate broadsheet layout discipline.
- **Body & Summaries (`IBM Plex Sans`)**: Set at 16px with an unhurried 24px line height for prolonged reading and dense AI digest consumption.
- **Metadata & Categories (`label-mono-caps`)**: Uppercase, tracked out (`letterSpacing: 0.08em`), evoking ticker tape, teletype feeds, and column section headers.

## Layout & Spacing

The layout is a rigid, structural broadsheet grid system:
- **Desktop (1024px+)**: 12-column multi-column layout with 24px gutters. Key stories span 8 columns with 4-column companion rails, separated by crisp vertical 2px solid `#1F1B16` rules.
- **Tablet (768px - 1023px)**: 8-column layout with 20px gutters. Sub-briefs collapse under lead analyses.
- **Mobile (< 768px)**: 4-column layout with 16px gutters and margins, converting column separators into horizontal hairline rules.

Vertical spacing adheres strictly to a baseline 4px/8px rhythm. Padding within cards and containers remains tight and deliberate, reinforcing the high information density typical of print journals.

## Elevation & Depth

Visual hierarchy rejects blur-based drop shadows, ambient diffusion, and glassy translucent layers:
- **Hard Cast Shadows**: Interactive cards, active tags, and floating UI modules deploy a physical 4px hard offset shadow: `box-shadow: 4px 4px 0px 0px #1F1B16`.
- **Active State Transition**: When pressed or active, cards and buttons translate down and right by 2px with an accompanying reduced shadow (`2px 2px 0px 0px #1F1B16`), giving mechanical tactile feedback.
- **Structural Framing**: Outlines use 2px solid `#1F1B16` borders across all containers and buttons. Hairline inner section divides use 1px solid `#1F1B16` to delineate nested sections without visual noise.

## Shapes

Shapes utilize a subtle 4px border radius (`roundedness: 1`), softening the edges slightly while preserving the rectilinear feel of a cut-paper newspaper sheet. Tags, buttons, inputs, and cards all share this micro-radius. Rounded pills or circle-dominant UI components are strictly forbidden.

## Components

### Buttons
- **Primary**: Background `#C23B1F`, text `#FFFDF8`, 2px solid `#1F1B16` border, hard shadow `4px 4px 0px #1F1B16`, font `label-mono-caps` uppercase. On hover: background shifts slightly darker; on active: translates `translate(2px, 2px)` with shadow `2px 2px 0px #1F1B16`.
- **Secondary / Ghost**: Background `#FFFDF8`, text `#1F1B16`, 2px solid `#1F1B16` border, `4px 4px 0px #1F1B16` shadow.

### Cards & News Blocks
- **Card Surface**: Background `#FFFDF8`, 2px solid `#1F1B16` border, `4px 4px 0px #1F1B16` shadow, 4px border radius.
- **Header Section**: Features an upper classification bar with category, source, and reading time split by 1px solid horizontal ruled lines.
- **Editorial Lead Card**: Features a double-bordered top rule (3px solid `#1F1B16`, 2px gap, 1px solid `#1F1B16`) to replicate front-page styling.

### Badges, Tags & Source Indicators
- **Verified Source Badge**: Solid background `#1F6F68`, text `#FFFDF8`, 1px solid `#1F1B16` border, uppercase 11px font.
- **Active / Pin Chip**: Solid background `#F2C14E`, text `#1F1B16`, 2px solid `#1F1B16` border, 2px hard shadow.
- **Category Ticker Tag**: Background `#F4EFE6`, text `#1F1B16`, 1px solid `#1F1B16` border, `label-mono-caps`.

### Form Inputs & Search Fields
- **Search & Input Bars**: Background `#FFFDF8`, 2px solid `#1F1B16` border, 4px border radius, text `#1F1B16`, placeholder `#5B5348`. When focused, retains the 2px border and casts an offset `4px 4px 0px #1F1B16` shadow without a colored focus ring.

### Checkboxes & Radios
- Square boxes (and diamond toggles for radios), 2px solid `#1F1B16` border, `#FFFDF8` background. Checked state features a flat fill of `#C23B1F` with a solid `#FFFDF8` inner square mark.

### News Summarizer Drawer & Intelligence Panels
- Slide-out sheets and panels framed by a 2px left border in solid `#1F1B16` with a hard drop shadow on desktop viewports. Bulleted AI summaries leverage custom 4x4px square solid black bullet nodes instead of standard circles.