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
- `Actor/Character/MaskRacoon` → `heroes/malabarista*.png`
- `Actor/Monster/Owl2` → `heroes/coruja*.png` (herói feito de monstro, como o Envenenador)
- `Actor/Character/SkeletonDemon` → `heroes/carcereiro*.png`
- `Actor/Character/NinjaWater` → `heroes/guardia*.png`
- `Actor/Character/GladiatorBlue`, `RedGladiator` → `minions/melee_*.png`
- `Actor/Character/NinjaBlue`, `NinjaRed` → `minions/ranged_*.png`
- `Actor/Boss/DemonCyclop/Idle.png` → `monsters/ciclope_idle.png`
- `Actor/Monster/Mushroom/mushroom.png`, `Beast2/Beast2.png`, `Bear/SpriteSheet.png` → `monsters/cogumelo|fera|urso.png`
- `Items/Scroll/ScrollThunder|ScrollPlant|ScrollIce` → `runes/velocidade|cura|escudo.png`
- `Backgrounds/Tilesets/TilesetFloor|Water|Nature|Towers` → `tiles/*.png`
- `Backgrounds/Animated/Flag`, `FX/Projectile`, `FX/Elemental/Explosion`, `FX/Smoke/Smoke`, `FX/Projectile/Shuriken`, `FX/Projectile/Kunai`, `Actor/Character/Shadow.png` → `fx/*.png`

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
- `ui/panel_dark.png`: `ui/panel.png` com o miolo pintado de escuro (para a moldura do HUD no Phaser)
- `Items/Treasure/GoldCoin` → `ui/coin.png`
- `Ui/Skill Icon/Spell/Permutation` → `ui/retorno.png` (voltar para a base)
- `Items/Potion/LifePot` → `ui/items/pocao.png` (ampliada 2× sobre um fundo 24×24 no formato dos ícones)
- Ícones dos itens (`ui/items/<id>.png`, 24×24), montados por script:
  - Sprite de `Items/` (ampliado 2× quando cabe) no meio de um fundo liso da cor da classe, com os cantos vazados; as melhorias ganham brilhos nos cantos. Lutador: `Weapons/Axe` → `machado`, `Tool/Axe` → `carrasco`, `Weapons/Sword2` → `laminaSanguinaria`, `Weapons/BigSword` → `presaSanguinario`, `Weapons/Hammer` → `martelo`, `Tool/Hammer` → `trovejante`. Assassino: `Weapons/Sai` → `adaga`, `Tool/Sickle` → `ceifadora`, `Projectile/Caltrop` → `capuz`, `Projectile/Shuriken` → `emboscada`, `Projectile/Kunai` → `laminaCurva`, `Weapons/Katana` → `crepuscular`. Atirador: `Weapons/Bow` e `Bow2` (em pé) → `arcoCurto`, `tresPenas`, `Projectile/Arrow` → `aljava`, `Resource/feather` → `olhoFalcao`, `Weapons/Fork` → `presaMorcego`, `Weapons/Lance2` → `sanguessuga`. Mago: `Weapons/Book` → `tomo`, `Object/Book` → `grimorio`, `Resource/GemPurple` → `cristal`, `Weapons/MagicWand` → `cajado`, `Weapons/Whip` → `varinha`, `Scroll/ScrollFire` → `pergaminho`. Tanque: `Resource/GemRed` → `gema`, `Potion/Heart` → `colosso`. Suporte: `Treasure/SilverCup` → `calice`, `Object/PanFlute` → `flauta`, `Scroll/Scroll` → `estandarte`, `Scroll/ScrollRock` → `vanguarda`.
  - Ícone de `Ui/Skill Icon/` com o fundo recolorido para a cor da classe: `Items & Weapon/Armor` → `colete`, `Helmet` → `ourico`, `Spell/DefenseUpgrade` → `manto`, `Spell/Counter` → `bastiao`, `Items & Weapon/Amulet` → `pingente`, `Items & Weapon/Ring` → `relicario`, `Items & Weapon/Boot` → `botas` (fundo original) e `botasGuerreiro`, `botasFirmeza`, `botasSombrias`, `botasCacador`, `botasSabio`, `botasAladas`.
- `ui/roles/<classe>.png` (selos 11×11 da função do herói no lobby): não vêm do pacote, desenhados por script para o projeto (CC0), com o fundo nas cores das classes dos ícones de itens: espada (lutador), caveira (assassino), alvo (atirador), estrela (mago), escudo (tanque) e cruz (suporte).
- `Ui/Skill Icon/*` → `ui/skills/<herói>_<Q|W|R>.png` (ícones das habilidades na tela da sala):
  Cavaleiro `Job & Action/Punch`, `Spell/DefenseUpgrade`, `Spell/RockSpike`; Maga `Spell/Fireball`, `Meteo/Snow`, `Spell/Explosion`;
  Arqueiro `Items & Weapon/Arrow`, `Items & Weapon/Boot`, `Spell/Vision`; Monge `Spell/Heal`, `Spell/LuckUpgrade`, `Meteo/Sun`;
  Ninja `Items & Weapon/Shuriken`, `Spell/Mist`, `Spell/Death`; Samurai `Spell/Cut`, `Spell/OrbFire`, `Items & Weapon/Kunai`;
  Xamã `Spell/BookThunder`, `Job & Action/Harvest`, `Meteo/Rain`; Princesa `Job & Action/Sing`, `Spell/BookLight`, `Items & Weapon/Scroll`;
  Envenenador `Job & Action/Potion`, `Spell/Camouflage`, `Spell/OrbPlant`; Berserker `Spell/Downgrade`, `Job & Action/Talk`, `Spell/Necromancy`;
  Malabarista `Meteo/Moon`, `Spell/BookWind`, `Items & Weapon/Guard`; Coruja `Spell/OrbDarkness`, `Spell/Upgrade`, `Spell/BookDarkness`;
  Carcereiro `Items & Weapon/Hook`, `Job & Action/Interact`, `Spell/BookDeath`; Guardiã `Spell/WaterCanon`, `Spell/OrbWater`, `Job & Action/Water`

Música (`Audio/Musics`), com volume normalizado (loudnorm, -18 LUFS) e convertida para `.ogg` (Vorbis, ~70 kbps) e `.m4a` (AAC, 80 kbps; o Safari não toca `.ogg`) → `music/*`:
- `1 - Adventure Begin` → `menu` (menu e lobby)
- `35 - Adventure` → `match` (partida)
