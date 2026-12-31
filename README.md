# del-editor

Browser GUI with python back-end to create and edit epistemic models and calculate their products
with event models. Creates TikZ images for use in LaTeX. Note: this software was created with AI-assitance.

![The DEL editor: an epistemic model, an event model and their product update](images/editor.png)

Dynamic epistemic logic (DEL) describes what agents know, and how that changes when
something happens. An **epistemic model** is a graph of possible worlds. An arrow of
agent a from one world to another means that in the first world, a considers the second
possible. An **event model** is a graph of possible events, drawn in the same way. Their
**product update** is a new epistemic model: what everybody knows after the event.

In this editor you draw the two models in your browser, and one button computes the
product update. You can use the result as the start of the next update.

In the picture, neither a nor b knows whether p. Then a is told that p, in private. In
the actual world of the result, the double circle, a knows that p, and b still thinks
that nothing happened.

A second program in this folder does the same for
[plausibility models](#the-plausibility-editor), which also describe beliefs.

## Starting it on Windows

You need [Python](https://www.python.org/downloads/) 3.7 or newer and a browser.
Nothing else has to be installed.

1. On this page, click **Code**, then **Download ZIP**.
2. Right-click the downloaded file, choose **Extract All**, then **Extract**.
3. Open the new folder. If it only contains another folder, open that one too,
   until you see `start.py`.
4. Click in the address bar at the top of the window, type `cmd` and press Enter.
   A black window opens.
5. Type this and press Enter:

   ```
   py start.py
   ```

   The editor opens in your browser. If Windows does not know `py`, type
   `python start.py` instead.
6. Leave the black window open while you draw. Press Ctrl+C in it to stop.

If the browser does not open by itself, go to http://127.0.0.1:8765/

On macOS or Linux, open a terminal in the folder and type `python3 start.py`.

The program runs on your own computer. It sends nothing to the internet, and other
computers cannot reach it.

### First steps

1. Click **Example**, and then **Compute product update**. You now see the picture at
   the top of this page.
2. Click **New** to start your own drawing. Double-click an empty spot to add a world
   or an event.
3. Click a world to type the letters that are true there, such as `p, q`. Click an
   event to type its precondition, such as `p and not K_a p`.
4. Point at a world and drag its blue dot to another world to draw an arrow. Click the
   dot for a loop.

### Getting the newest version

1. Save the drawings you want to keep with **Save file**.
2. Stop the old version with Ctrl+C in its black window. If you leave it running,
   the new `start.py` only opens the old version again.
3. Download the ZIP again and follow the steps above. The new version comes in its
   own folder, so you can delete the old one once the new one works. First move
   out any drawings that you saved in the old folder.

## What it can do

- Draw worlds, events and arrows with the mouse, with undo, and save them in a file.
- **Generate** worlds: type `p, q, r` and get the 8 worlds with all combinations of
  true and false.
- Use [formulas](#formulas) as preconditions of events. `K_a p` means that a knows p.
- [Align a drawing](#align-and-export) with one click, and save it as a PNG image or as
  TikZ code for LaTeX.
- Use reading actions: in the event `(a:b)`, agent a learns everything that b knows.
- Group the worlds of the result per event with **Bundle by event**.
- Change facts, check sentences and work with networks, as shown below.

[MANUAL.txt](MANUAL.txt) explains all of this in more detail.

### Formulas

You type formulas in preconditions, in postconditions and in the model checker. Each
part can be written in several ways:

| Meaning | Type one of these |
| --- | --- |
| p is true | `p` (a letter can also be a word, such as `rain` or `p1`) |
| always true, never true | `true` or `⊤`, `false` or `⊥` |
| not p | `not p`, `~p`, `!p`, `¬p` |
| p and q | `p and q`, `p & q`, `p ∧ q` |
| p or q | <code>p or q</code>, <code>p &#124; q</code>, <code>p ∨ q</code> |
| if p then q | `p implies q`, `p -> q`, `p → q` |
| agent a knows p | `K_a p`, `[a]p` |
| p is possible for a | `M_a p`, `<a>p` |

`not`, `K_a` and `M_a` go first, then `and`, then `or`, then `implies`. So `K_a p and q`
means `(K_a p) and q`. Use brackets for another order, as in `K_a (p and q)`. You can put
operators inside each other: `K_b (K_a p or K_a not p)` says that b knows that a knows
whether p.

Events have two more fields, with their own notation:

| Field | Example | Meaning |
| --- | --- | --- |
| Reading | `(a:b)` | a reads b |
| | `({a,b}:{c,d})` | a and b both read c and d |
| | `(a:b, c:d)` | a reads b, while c reads d |
| Postcondition | `q := not q` | q gets the other truth value |
| | `p := true, r := K_a q` | p becomes true, and r becomes true exactly where a knows q |

What is not included yet:

- **A language for events.** You draw events, but you cannot use them inside a formula.
  So you cannot type `[(a:b)]p`, "after a reads b, p is true". Compute the update and
  check `p` in the result instead.
- **Knowledge of groups.** There are no operators for common knowledge or distributed
  knowledge.

The [plausibility editor](#the-plausibility-editor) has extra operators for belief.

### Align and export

Every drawing has these buttons, also the result and the networks:

- **Align** moves the worlds or events to an even grid, close to where you put them.
- **Save PNG** saves the drawing as an image.
- **TikZ code** gives code for the same drawing, to paste into a LaTeX document. You need
  `\usepackage{tikz}` there.

The colours of the model checker and the network propositions are kept in both.

### Events that change facts

An event can have a postcondition. Here the event switches a light: `q := not q` turns
q from true to false. Everybody sees it, but still nobody knows whether p.

![An event with the postcondition q := not q](images/postcondition.png)

### Model checker

Click the checkmark and type a sentence. Worlds where it is true become green, the
others red.

<img src="images/model-checker.png" alt="The model checker with the sentence K_a p" width="480">

### Network mode

Reading actions can also describe hacking: c can only read b if c has access to b. Turn
on **Network** to draw who has access to whom. Every world has its own network, made of
propositions: `aNb` says that a has access to b. The editor shows them in blue. So
agents can be uncertain about the network, or about whether they were hacked.

In the network windows, solid arrows are access in all worlds and dashed arrows only in
some. New access is green. In this picture, b does not know whether c has access to it.

![Network mode: b does not know whether c has access to it](images/network.png)

#### Hacking rules

For an event such as `(c:b)`, in which c reads b, the editor writes the precondition and
the postcondition of the hack. The precondition is `cNb`: c needs access to b. The
postcondition depends on the **Network reading rule** that you choose at the top:

| Rule | What happens if c reads b | Postcondition with agents a, b and c |
| --- | --- | --- |
| copy access | c also gets the access that b has, and b keeps it | `cNa := cNa or bNa` |
| steal access | c gets the access that b has, and b loses all its access | `bNa := false, bNc := false, cNa := cNa or bNa` |

With **steal access**, a and b can also hack each other in one event, as in `(a:b, b:a)`.
**Mutual hack** says what then happens to their access to each other:

| Mutual hack | What happens |
| --- | --- |
| destructive | a and b lose access to each other |
| canceling | a and b keep access to each other |

In both cases they swap the access that they have to other agents.

You can change the conditions by hand, for example to make your own rule. The update uses
only the conditions that you see. **Add "hack failed" event** adds an event for the worlds
where c has no access to b.

## The plausibility editor

The second program computes the action-priority update of plausibility models. Start
it in the same way, with:

```
py start_plausibility.py
```

![The plausibility editor](images/plausibility.png)

[MANUAL-plausibility.txt](MANUAL-plausibility.txt) explains the arrows and the
extra operators, such as `B_a p` for belief. Both programs can run at the same time.

## Examples

Both programs have an **Example** button. The folder `examples` has more drawings
for the DEL editor. Open them with **Open file**:

| File | What it shows |
| --- | --- |
| `hacking.json` | Three agents. Agent c reads b. |
| `light-switch.json` | An event that changes a fact: the light q goes off or on, and everybody knows it. |
| `uncertain-network.json` | Agent b does not know whether c has access to it. Agent c reads b, and b does not know whether that happened. |
| `guard-riddle.json` | A riddle with three facts, p1, p2 and p3. Guard a knows which of them are equal, guard b knows whether the number of true ones is even or odd. Guard a reads b. |

## Files

| Path | Contents |
| --- | --- |
| `start.py`, `start_plausibility.py` | start the two programs |
| `engine/` | the logic, in Python, and its tests |
| `web/` | the page that you draw on, in JavaScript |
| `examples/` | example drawings |
| `images/` | the screenshots on this page |

To run the tests, type this in the folder with `start.py`:

```
py -m unittest
```

## Credit

The models, the updates and most examples come from published work. The main
sources are:

- Alexandru Baltag and Bryan Renne,
  [Dynamic Epistemic Logic](https://plato.stanford.edu/archives/win2016/entries/dynamic-epistemic/),
  The Stanford Encyclopedia of Philosophy (Winter 2016 Edition).
- Alexandru Baltag and Sonja Smets,
  [Learning What Others Know](https://arxiv.org/abs/2109.07255), for the reading actions.

The two manuals say what was used from where. The authors have not checked or
endorsed this program, and any mistakes in it are not theirs. Page numbers in
the code refer to the PDF version of the encyclopedia article, unless another paper is
named. The papers are not included here.

## License

Copyright (c) 2026 Daan Hoogcarspel. This project is source available, under the MIT
License with the Commons Clause. You may use, change and share it for free, but you may
not sell it, or sell a product or service whose value comes entirely or substantially
from it. [LICENSE](LICENSE) has the exact terms.
