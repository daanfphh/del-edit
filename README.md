# del-editor

Vibe-coded GUI to create and edit epistemic models and calculate their products
with event models. Creates TikZ images for use in LaTeX.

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
- Use formulas as preconditions of events. `K_a p` means that a knows p.
- Save every drawing as a PNG image or as TikZ code for LaTeX.
- Use reading actions: in the event `(a:b)`, agent a learns everything that b knows.
- Group the worlds of the result per event with **Bundle by event**.
- Change facts, check sentences and work with networks, as shown below.

[MANUAL.txt](MANUAL.txt) explains all of this, including how to type formulas.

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

For the event `(c:b)`, in which c reads b, the editor writes the conditions of the hack.
You can change them:

- The precondition `cNb` says that c needs access to b.
- The postcondition `cNa := cNa or bNa` says that c also gets the access that b has.

In the network windows, solid arrows are access in all worlds and dashed arrows only in
some. New access is green. In this picture, b does not know whether c has access to it.

![Network mode: b does not know whether c has access to it](images/network.png)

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
