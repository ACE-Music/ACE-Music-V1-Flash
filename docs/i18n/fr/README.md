<p align="center"><img src="../../images/flash-logo.jpg" alt="ACE Music v1 Flash" width="160"></p>
<h1 align="center">ACE Music V1 Flash</h1>
<h3 align="center">Loop Is All You Need for SOTA Music Generation</h3>
<p align="center">
    <a href="https://acemusic.ai"><img src="https://img.shields.io/badge/ACE%20Music-acemusic.ai-111111" alt="ACE Music"></a>
    <a href="https://huggingface.co/ACE-Music/ACE-Music-V1-Flash"><img src="https://img.shields.io/badge/Hugging%20Face-model-FFD21E?logo=huggingface&logoColor=black" alt="Hugging Face"></a>
    <a href="https://huggingface.co/spaces/ACE-Music/ACE-Music-V1-Flash"><img src="https://img.shields.io/badge/Hugging%20Face-Space-FFD21E?logo=huggingface&logoColor=black" alt="Hugging Face Space"></a>
    <a href="https://modelscope.cn/models/acemusic/ACE-Music-V1-Flash"><img src="https://img.shields.io/badge/ModelScope-model-624AFF?logo=modelscope&logoColor=white" alt="ModelScope"></a>
    <a href="https://acemusic.ai/acemusic-v1-flash/"><img src="https://img.shields.io/badge/Project-page-2EA44F" alt="Page du projet"></a>
    <a href="https://discord.gg/PeWDxrkdj7"><img src="https://img.shields.io/badge/Discord-join-5865F2?logo=discord&logoColor=white" alt="Discord"></a>
</p>

[English](../../../README.md) · [简体中文](../zh/README.md) · [日本語](../ja/README.md) · [한국어](../ko/README.md) · Français

**ACE Music v1 Flash** est la version d'ACE Music v1 entraînée spécifiquement pour l'inférence locale ; ACE Music v1 est classée première sur [AA](https://artificialanalysis.ai/music/leaderboard/vocals). Flash combine une inférence rapide avec les meilleurs scores de qualité musicale et de suivi du prompt parmi les modèles à poids ouverts que nous avons comparés sur [WSB](https://huggingface.co/datasets/m-a-p/WildSongBench) et [ASB](../../RESULTS.md#ace-song-bench-asb). Il repose sur [Qwen3.5 2B](https://huggingface.co/Qwen/Qwen3.5-2B-Base) modifié en un [**transformer en boucle**](https://arxiv.org/abs/2610.23036), et il diffuse des chansons entières sur votre propre machine plus vite qu'elles ne se jouent. Open source, gratuit, local d'abord. Si vous préférez ne rien installer, essayez-le en ligne sur [acemusic.ai](https://acemusic.ai/acemusic-v1-flash/).

<p align="center">
  <a href="../../MODELS.md"><b>Modèles</b></a> ·
  <a href="#install"><b>Installation</b></a> ·
  <a href="#evaluation"><b>Évaluation</b></a> ·
  <a href="#architecture"><b>Architecture</b></a> ·
  <a href="#docs"><b>Documentation</b></a>
</p>

<p align="center">
  <img src="../../images/overview.png" alt="Indice global WildSongBench en fonction du temps jusqu'au premier audio pour onze systèmes : Flash est le plus rapide, et tous les systèmes sauf Mureka 9 sont à la fois plus lents et moins bien classés" width="56%">
  <a href="https://artificialanalysis.ai/music/leaderboard/vocals"><img src="../../images/aa-vocal-leaderboard.png" alt="Classement vocal d'Artificial Analysis, 3 décembre 2026 : ACE Music v1 hébergé est premier avec un Elo de 1158" width="41%"></a>
</p>

<p align="center">
  <img src="../../images/app-page.gif" alt="Créer une chanson avec Flash, ajuster le tempo, consulter la partition et enregistrer un MP3" width="100%">
</p>

<p align="center"><a href="../../APP.md#make-a-song">Guide de Flash</a> · <a href="../../APP.md#the-score">Modifier la partition</a> · <a href="../../APP.md#cover-a-song">Créer une reprise</a></p>

<a id="models"></a>

L'application de bureau prend en charge les [modèles audio pour chansons, voix et effets sonores](../../MODELS.md) dans un seul espace de travail.

### Ce que Flash sait faire

- 🎤 **Une chanson entière à partir d'un prompt.** Jusqu'à 10 minutes en stéréo 48 kHz, chantées dans 30 langues ou instrumentales, à partir d'une description et de paroles facultatives.
- ⚡ **Vous l'entendez pendant qu'elle s'écrit.** Premier audio après 4,4 s sur une RTX 5090 et 10,7 s sur un M5 Max ; une chanson de 3 min 40 s est terminée en 55 s.
- 💻 **Votre matériel suffit.** Apple silicon, NVIDIA, AMD, Vulkan ou CPU, jusqu'à un GPU de portable avec 8 Go.
- 🎼 **La partition vous appartient.** Flash peut d'abord écrire la mélodie et les accords en notation ABC, suivre vos modifications et créer une reprise d'une chanson que vous lui donnez. Déplacez le chant d'une octave ou transposez toute la partition pour une autre voix.
- 🎛️ **Plan · JSON** Aperçu d'un plan Flash avant de générer l'audio. Modifiez la description, la langue, le tempo, la tonalité, la mesure et la durée. Enregistrez les entrées en JSON pour les réutiliser plus tard.
- 🧰 **Un seul programme pour tous les usages.** `acemusic` est une application de bureau, une page web, une ligne de commande, un service d'arrière-plan avec une API HTTP et une compétence d'agent.

<a id="install"></a>

## Installation

**Téléchargez l'application.** La [dernière version](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest) contient les installeurs : `.dmg` pour macOS, setup `.exe` ou `.msi` pour Windows, `.deb`, `.rpm` ou `.AppImage` pour Linux. Le premier lancement choisit la configuration adaptée à votre GPU et télécharge les modèles. Téléchargements directs de la plus récente version : [macOS (Apple silicon)](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/ACE-Music-macOS-arm64.dmg) · [Windows](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/ACE-Music-Windows-x64-setup.exe) · [Linux AppImage](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/ACE-Music-Linux-x86_64.AppImage). L'application se met ensuite à jour toute seule.

**Premier lancement sur macOS**

1. Ouvrez le `.dmg`, glissez **ACE Music** dans **Applications**, puis ouvrez-la depuis ce dossier.
2. Si macOS ne parvient pas à vérifier l'application et que vous faites confiance au téléchargement, allez dans **Réglages système → Confidentialité et sécurité**, faites défiler vers le bas et cliquez sur **Ouvrir quand même**. Sur macOS 14, vous pouvez aussi faire un clic droit sur **ACE Music** dans le Finder et choisir **Ouvrir**.

Si macOS indique que l'application est **endommagée**, supprimez cette copie et retéléchargez-la depuis la version officielle ci-dessus. [Le guide d'Apple](https://support.apple.com/en-us/102445)

**Ou installez depuis un terminal.** Une seule ligne installe le programme, son environnement Python et les modèles pour votre GPU :

```sh
curl -fsSL https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/install.sh | sh    # macOS (Apple silicon), Linux (x86-64)
```

```powershell
irm https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/install.ps1 | iex         # Windows
```

Ensuite, créez une chanson à partir d'un des 200 exemples intégrés (`acemusic examples` les liste), ou de votre propre description :

```sh
acemusic run --example 009 -o duet.flac
acemusic run "your description of the song" --lyrics-file lyrics.txt -o song.flac
```

Le premier lancement démarre un service en arrière-plan. Ouvrez http://127.0.0.1:23765 pour accéder à la page : elle joue la chanson au fur et à mesure de son arrivée, affiche sa partition et conserve chaque version.

📖 **[Guide d'installation](../../INSTALL.md)** : ce dont chaque machine a besoin (environ 13 Go de disque, à partir de 8 Go de mémoire GPU), tous les backends et toutes les précisions, et l'installation depuis les sources.

Dans **Prompts**, filtrez les exemples par source, langue ou style. Sélectionner un exemple ne modifie que la description et les paroles. Le contrôle de volume dans la barre de lecture ajuste la lecture sans modifier l'audio exporté.

<a id="evaluation"></a>

## Évaluation

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../images/quality-dark.svg">
    <img src="../../images/quality-light.svg" alt="Moyenne SongBench sur WildSongBench pour dix modèles à poids ouverts : Flash est en tête avec 6,582, puis YuE2 avec 6,494" width="49%">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../images/control-dark.svg">
    <img src="../../images/control-light.svg" alt="Suivi du prompt Q3O sur WildSongBench pour dix modèles à poids ouverts : Flash est en tête avec 4,791, puis YuE2 avec 4,682" width="49%">
  </picture>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../images/speed-dark.svg">
  <img src="../../images/speed-light.svg" alt="Temps jusqu'au premier audio et facteur temps réel sur onze machines ; toutes sont plus rapides que le temps réel" width="100%">
</picture>

- **Global.** Sur WildSongBench, Flash a le premier audio le plus rapide et l'indice global le plus élevé de tous les modèles à poids ouverts : 83,28, en moyennant les indices de qualité et d'alignement au texte calculés comme dans l'article YuE2. Seul Mureka 9 obtient un meilleur score (83,94), et il lui faut 16 s pour démarrer. Les entrées sont dans [Résultats](../../RESULTS.md#quality-and-speed-overview).
- **Qualité.** Sur WildSongBench, le benchmark de l'article YuE2, Flash obtient le meilleur score SongBench des modèles à poids ouverts : 6,582, devant YuE2 à 6,494.
- **Contrôle.** Flash suit aussi son prompt plus étroitement que les autres : 4,791 sur Q3O, où Qwen3-Omni évalue la correspondance entre chaque chanson et sa description. Aucun système des tableaux de l'article YuE2, hébergé ou ouvert, ne fait mieux.
- **Vitesse.** Toutes les machines que nous avons mesurées écrivent une chanson plus vite qu'elle ne se joue, de 8 fois plus rapide sur une RTX 5090 à 1,2 fois sur une Radeon 16 Go.

[Résultats](../../RESULTS.md) contient tous les tableaux, y compris toutes les lignes de l'article YuE2. [Reproduire les résultats](../../REPRODUCE.md) liste les prompts, les seeds et les évaluateurs.

<a id="architecture"></a>

## Architecture

**Le transformer en boucle.** Le modèle de langage est Qwen3.5 2B dont les 24 couches sont utilisées comme 32, dans l'agencement prélude–bloc récurrent–coda de [Towards Looped Models Done Right](https://arxiv.org/abs/2610.23036). Les 8 couches centrales, le bloc récurrent, s'exécutent deux fois par jeton par défaut. Les mêmes poids supportent une, deux ou trois passes. Avant chaque passe, une écriture d'entrée mélange la sortie du prélude dans l'état conservé de la passe précédente, afin que la seconde passe affine la première. Flash obtient la profondeur d'un modèle plus large pour le poids et la mémoire d'un modèle plus petit, ce qui lui permet de tourner sur un portable.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../images/loop-dark.svg">
  <img src="../../images/loop-light.svg" alt="Un jeton passe par les huit couches du prélude, par les huit couches du bloc récurrent deux fois, puis par les huit couches du coda" width="100%">
</picture>

<p align="center"><sub>Un jeton (le point) passe par les 8 couches du prélude, par les 8 couches du bloc récurrent deux fois (orange), et par les 8 couches du coda.</sub></p>

**Passes dans le bloc récurrent.** Le paramètre par défaut est de deux passes. Les poids ont été entraînés aux trois profondeurs. La moyenne WildSongBench est de 6,463 ; 6,484 et 6,509 avec une, deux et trois passes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../images/second-pass-dark.svg">
  <img src="../../images/second-pass-light.svg" alt="Résultats WildSongBench avec une, deux et trois passes : moyenne SongBench de 6,463 ; 6,484 et 6,509 ; Q3O de 4,787 ; 4,741 et 4,756 ; musicalité SongBench de 5,629 ; 5,658 et 5,677" width="100%">
</picture>

<p align="center"><sub>Mêmes poids et même décodeur, 192 prompts avec partition, deux candidats par prompt. <a href="../../RESULTS.md#passes-through-the-core">Toutes les métriques</a>.</sub></p>

**Du prompt à l'audio.** Trois modèles s'enchaînent, et l'audio est diffusé pendant que la chanson s'écrit encore :

- **Le modèle de langage en boucle** écrit un plan, une partition facultative en notation ABC, puis 25 jetons musicaux par seconde.
- **DSpark**, un modèle draft, propose plusieurs jetons à la fois ; le modèle de langage conserve ceux qu'il aurait échantillonnés.
- **Un DiT 2B et un décodeur convolutif** transforment les jetons en audio, une fenêtre de 30,72 s à la fois.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../images/pipeline-dark.svg">
  <img src="../../images/pipeline-light.svg" alt="La description et les paroles passent par le modèle de langage, le DiT puis le décodeur audio ; les fenêtres diffusées se chevauchent" width="100%">
</picture>

<p align="center"><sub>Orange : le modèle de langage et ce qu'il écrit. Bleu : le DiT et le décodeur audio. En bas : les fenêtres du streaming ; le bleu clair est rendu à nouveau pour que chaque fenêtre prolonge la précédente.</sub></p>

[Comment ça marche](../../HOW_IT_WORKS.md) donne le détail.

<a id="usage"></a>

## Utilisation

| Commande | Ce qu'elle fait |
| --- | --- |
| `acemusic run DESCRIPTION` | créer une chanson ; `--lyrics-file`, `--duration`, `--seed`, `--abc` (écrire d'abord une partition), `--cover SONG_OR_FILE`, `-o FILE` |
| `acemusic examples` | 200 prompts d'exemple dans 30 langues ; utilisez-en un avec `run --example ID` |
| `acemusic list` / `show SONG` | la bibliothèque, et le plan, les paroles et la partition d'une chanson |
| `acemusic retake SONG --at 30` | conserver les 30 premières s et réécrire la suite |
| `acemusic export SONG -o song.mp3` | enregistrer une chanson en FLAC, MP3 ou WAV |
| `acemusic service start` / `stop` | charger les modèles en arrière-plan, ou les libérer |
| `acemusic profile` | mesurer les performances de cet ordinateur |

Les agents de codage peuvent installer et piloter `acemusic` grâce à la compétence incluse, [skills/acemusic](../../../skills/acemusic/SKILL.md) :

```sh
npx skills add ACE-Music/ACE-Music-V1-Flash
```

Dans Claude Code : `/plugin marketplace add ACE-Music/ACE-Music-V1-Flash`, puis `/plugin install acemusic@acemusic`. Pour Gemini : `gemini skills install https://github.com/ACE-Music/ACE-Music-V1-Flash.git --path skills/acemusic`.

<a id="docs"></a>

## Documentation

| Document | Ce qu'il couvre |
| --- | --- |
| [Installation et modèles](../../INSTALL.md) | chaque machine et chaque précision, le mode 8 Go, l'installation depuis les sources, où sont installés les modèles |
| [Backend audio.cpp facultatif](../../AUDIOCPP.md) | modèles GGUF locaux pour la musique, la voix et les effets sonores, sélection de compilation et retour arrière |
| [GPU Moore Threads](../../MUSA.md) | préparer manuellement un environnement MUSA : PyTorch, vLLM et MATE, et les précisions que la carte supporte |
| [Ligne de commande](../../CLI.md) et [référence des commandes](../../../skills/acemusic/references/cli.md) | chaque commande par tâche, et chaque option |
| [Guide de l'app](../../APP.md) et [client de bureau](../../desktop.md) | la page et l'application de bureau : créer, modifier et reprendre des chansons, la bibliothèque, les réglages |
| [API HTTP](../../API.md) | chaque requête que le service accepte, avec des exemples |
| [Reprises](../../COVER.md) | suivre un enregistrement ou une partition ABC |
| [Écrire des prompts](../../PROMPTING.md) | comment écrire la description et les paroles, et les réglages qui les remplacent |
| [Comment ça marche](../../HOW_IT_WORKS.md) | les trois modèles, le transformer en boucle, le streaming |
| [Résultats](../../RESULTS.md) et [comment les reproduire](../../REPRODUCE.md) | tous les tableaux de qualité et de vitesse, les lignes de l'article YuE2, prompts, seeds et évaluateurs |
| [Tester votre machine](../../PROFILE.md) | `acemusic profile` et comment le lire |
| [Hygon DCU](../../HYGON_DCU.md) | préparer manuellement un environnement DTK : PyTorch, Triton et vLLM, et les précisions que la carte supporte |
| [Développement](../../DEVELOPMENT.md) | compiler depuis les sources, les dossiers, les tests et les interfaces internes |
| [Remerciements et code tiers](../../ACKNOWLEDGEMENTS.md) | le travail sur lequel ce modèle s'appuie, et les licences du code qu'il inclut |

<a id="license"></a>

## Licence

Le code source de ce dépôt est sous [licence Apache 2.0](../../../LICENSE). Les poids de Flash sont publiés sous l'[ACE Music v1 Flash Community License Agreement](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/blob/main/LICENSE). Les composants tiers conservent leurs licences respectives, listées dans [Remerciements et code tiers](../../ACKNOWLEDGEMENTS.md). [Packages de modèles et licences](../../catalog/models.md)

<a id="citation"></a>

## Citation

Si Flash vous est utile dans votre travail, merci de le citer :

```BibTeX
@misc{acemusic2026flash,
	title={ACE Music v1 Flash: Loop Is All You Need for SOTA Music Generation},
	author={Junmin Gong, Yulin Song, Wenxiao Zhao, Sen Wang, Shengyuan Xu, Jing Guo, Ruibin Yuan, Junyan Jiang},
	howpublished={\url{https://github.com/ACE-Music/ACE-Music-V1-Flash}},
	year={2026},
	note={GitHub repository}
}
```

Flash s'appuie sur les transformers en boucle, Qwen3.5, DSpark, YuE2, εar-VAE2, SheetSage2, ACE-Step 1.5 et d'autres : voir [Remerciements et code tiers](../../ACKNOWLEDGEMENTS.md).

## Historique des étoiles

<a href="https://www.star-history.com/?repos=ace-music%2Face-music-v1-flash&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=ace-music/ace-music-v1-flash&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=ace-music/ace-music-v1-flash&type=date&legend=top-left" />
   <img alt="Graphique de l'historique des étoiles" src="https://api.star-history.com/chart?repos=ace-music/ace-music-v1-flash&type=date&legend=top-left" />
 </picture>
</a>
