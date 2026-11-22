# Ninja Adventure Asset Pack

Sprites, tilesets, efeitos e sons desta pasta vêm do **Ninja Adventure Asset Pack**,
de [Pixel-boy](https://pixel-boy.itch.io/) e AAA, licença **CC0** (domínio público; ver `LICENSE.txt`).

Página do pacote: https://pixel-boy.itch.io/ninja-adventure-asset-pack

Origem de cada arquivo (pasta do pacote → arquivo aqui):
- `Actor/Character/Knight` → `heroes/cavaleiro*.png`
- `Actor/Character/SorcererOrange` → `heroes/maga*.png`
- `Actor/Character/Hunter` → `heroes/arqueiro*.png`
- `Actor/Character/Monk` → `heroes/monge*.png`
- `Actor/Character/NinjaDark` → `heroes/ninja*.png`
- `Actor/Character/Samurai` → `heroes/samurai*.png`
- `Actor/Character/Shaman` → `heroes/xama*.png`
- `Actor/Character/Princess` → `heroes/princesa*.png`
- `Actor/Monster/Snake2` → `heroes/envenenador*.png` (herói feito de monstro: folha 64×64, só andar)
- `Actor/Monster/Beast` → `heroes/berserker*.png` (idem)
- `Actor/Character/GladiatorBlue`, `RedGladiator` → `minions/melee_*.png`
- `Actor/Character/NinjaBlue`, `NinjaRed` → `minions/ranged_*.png`
- `Actor/Boss/DemonCyclop/Idle.png` → `monsters/ciclope_idle.png`
- `Actor/Monster/Mushroom/mushroom.png`, `Beast2/Beast2.png`, `Bear/SpriteSheet.png` → `monsters/cogumelo|fera|urso.png`
- `Items/Scroll/ScrollThunder|ScrollPlant|ScrollIce` → `runes/velocidade|cura|escudo.png`
- `Backgrounds/Tilesets/TilesetFloor|Water|Nature|Towers` → `tiles/*.png`
- `Backgrounds/Animated/Flag`, `FX/Projectile`, `FX/Elemental/Explosion`, `FX/Smoke/Smoke`, `FX/Projectile/Shuriken`, `Actor/Character/Shadow.png` → `fx/*.png`

Sons (`Audio/`), convertidos para mono 22 kHz com volume normalizado → `sfx/*.wav`:
- `Sounds/Menu/Accept4`, `Accept2`, `Cancel2` → `click`, `ready`, `error`
- `Sounds/Hit & Impact/Hit5`, `Impact`, `Impact3` → `hit`, `hurt`, `tower`
- `Sounds/Whoosh & Slash/Slash3`, `Slash2` → `arrow`, `dash`
- `Sounds/Elemental/Fireball`, `Explosion`, `Explosion4` → `fireball`, `explosion`, `towerDown`
- `Sounds/Bonus/Coin` → `gold`
- `Sounds/Magic & Skill/Heal`, `Magic1`, `Sounds/Whoosh & Slash/Whoosh` → `heal`, `magic`, `smoke`
- `ping`, `pingAlert` (sinais rápidos): não vêm do pacote, são gerados por script (tons de seno), CC0.
- `Jingles/LevelUp1`, `Success1`, `GameOver2`, `Success4`, `GameOver4` → `levelUp`, `kill`, `death`, `victory`, `defeat`
- `Ui/Theme/Theme Wood/nine_path_panel`, `button_normal`, `button_hover`, `button_pressed`, `button_disabled`, `inventory_cell` → `ui/panel.png`, `ui/button*.png`, `ui/cell.png`
- `Ui/Font/NormalFont.ttf` → `ui/NormalFont.ttf` (espaço alargado de 1 para 4 pixels da fonte)
- `ui/panel_dark.png`: `ui/panel.png` com o miolo pintado de escuro (para a moldura do HUD no Phaser)
- `Items/Treasure/GoldCoin` → `ui/coin.png`
- `Ui/Skill Icon/Spell/Permutation` → `ui/retorno.png` (voltar para a base)
- `Items/Potion/LifePot` → `ui/items/pocao.png` (ampliada 2× sobre um fundo 24×24 no formato dos ícones)
- `Ui/Skill Icon/Spell/AttackUpgrade`, `MagicWeapon`, `Cut`, `Upgrade`, `BookWind`, `DefenseUpgrade`, `Counter`, `BookRock`, `OrbWater`, `OrbDarkness` → `ui/items/espada`, `lamina`, `sabre`, `luvas`, `manoplas`, `couraca`, `egide`, `capa`, `cristal`, `orbe`
- `Ui/Skill Icon/Items & Weapon/Guard`, `Armor`, `Helmet`, `Boot`, `Amulet` → `ui/items/montante`, `cota`, `armadura`, `botas`, `amuleto`
- `Ui/Skill Icon/*` → `ui/skills/<herói>_<Q|W|R>.png` (ícones das habilidades na tela da sala):
  Cavaleiro `Job & Action/Punch`, `Spell/DefenseUpgrade`, `Spell/RockSpike`; Maga `Spell/Fireball`, `Meteo/Snow`, `Spell/Explosion`;
  Arqueiro `Items & Weapon/Arrow`, `Items & Weapon/Boot`, `Spell/Vision`; Monge `Spell/Heal`, `Spell/LuckUpgrade`, `Meteo/Sun`;
  Ninja `Items & Weapon/Shuriken`, `Spell/Mist`, `Spell/Death`; Samurai `Spell/Cut`, `Spell/OrbFire`, `Items & Weapon/Kunai`;
  Xamã `Spell/BookThunder`, `Job & Action/Harvest`, `Meteo/Rain`; Princesa `Job & Action/Sing`, `Spell/BookLight`, `Items & Weapon/Scroll`;
  Envenenador `Job & Action/Potion`, `Spell/Camouflage`, `Spell/OrbPlant`; Berserker `Spell/Downgrade`, `Job & Action/Talk`, `Spell/Necromancy`
