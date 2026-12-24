import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import {
  Button, ButtonLink, Checkbox, Combobox, Dialog, Empty, FileDrop, Icon, LanguageMenu, LongList, Main, Mark, Menu, Notice, PageHead, Progress, RadioGroup, SelectField, Sheet, Squiggle, Tabs, TextArea, TextField, toast, UserText,
} from '../../ui/index.ts';
import './kit.css';

/*
 * Every component in every state, at #/kit. For contributors, so its own texts are English and not translated.
 * Add a new component here first: this page is what the accessibility test looks at.
 */

const YORUBA = { tag: 'yo', direction: 'ltr' } as const;
const UYGHUR = { tag: 'ug', direction: 'rtl' } as const;

function Part({ title, note, children }: { title: string; note?: string; children: ComponentChildren }) {
  return (
    <section class="kit-part">
      <div class="kit-label">
        <h2>{title}</h2>
        {note && <p class="soft">{note}</p>}
      </div>
      <div class="stack kit-show">{children}</div>
    </section>
  );
}

const COLOURS = ['paper', 'ink', 'ink-soft', 'action', 'marker', 'rule', 'margin-line', 'field', 'squiggle'];
const SIZES = ['hero', 'heading', 'title', 'large', 'body', 'small', 'user', 'word'];

export function Kit() {
  return (
    <>
      <PageHead>
        <LanguageMenu pseudo />
      </PageHead>
      <Main class="wide kit">
        <h1>Component kit</h1>
        <p class="reading">
          Everything the screens are made of, in every state. Import it from <code>src/ui/index.ts</code>. Switch the language at the
          top to Arabic for right-to-left, or to Pseudo to find text that is not translated or does not fit when it is longer.
        </p>
        <Squiggles />
        <Part title="Colours" note="From styles/tokens.css. Red is for squiggles only, yellow for where you are and what just changed.">
          <ul class="kit-colours">
            {COLOURS.map((name) => (
              <li key={name}>
                <span class="kit-colour" style={{ background: `var(--${name})` }} />
                <code>--{name}</code>
              </li>
            ))}
          </ul>
        </Part>
        <Part title="Type" note="Andika, regular and bold. The user's words are always larger than ours.">
          {SIZES.map((name) => (
            <p key={name} class="kit-size" style={{ fontSize: `var(--text-${name})` }}>
              --text-{name}
            </p>
          ))}
        </Part>
        <Buttons />
        <Fields />
        <Part title="Sheet" note="A page of the exercise book. The margin line is where the lines of the text begin.">
          <Sheet direction="ltr">
            <p lang="yo">Gbogbo ènìyàn ni a bí ní òmìnira; iyì àti ẹ̀tọ́ kọ̀ọ̀kan sì dọ́gba.</p>
          </Sheet>
          <Sheet direction="rtl">
            <p lang="ug">ھەممە ئادەم زانىدىنلا ئەركىن، ئىززەت-ھۆرمەت ۋە ھوقۇقتا باپباراۋەر بولۇپ تۇغۇلغان.</p>
          </Sheet>
        </Part>
        <Part title="User text" note="Sets language and direction, and keeps translation tools away. Sizes: word, body, plain.">
          <UserText language={YORUBA} size="word" block>
            ẹ̀tọ́
          </UserText>
          <UserText language={UYGHUR} size="word" block>
            ئەركىن
          </UserText>
          <UserText language={YORUBA} block>
            Wọ́n ní ẹ̀bùn ti làákàyè àti ti <mark>ẹ̀rí‐ọkàn</mark>.
          </UserText>
        </Part>
        <Navigation />
        <Messages />
        <Lists />
        <Part title="Progress" note="With a share when one is known, without when nobody can say.">
          <Progress label="Reading 3 of 12 files" share={0.25} onCancel={() => toast('Cancelled')} />
          <Progress label="Working" />
        </Part>
        <Part title="File drop">
          <FileDrop title="Drop your texts here" hint="Word, LibreOffice, plain text, web pages" multiple onFiles={(files) => toast(files.map((file) => file.name).join(', '))} />
        </Part>
        <Part title="Empty" note="What a screen shows while there is nothing to work on: why, and the way out.">
          <Empty title="No words to check yet">
            <p>They come from your texts. Put in a text first.</p>
            <Button kind="primary">Put in a text</Button>
          </Empty>
        </Part>
      </Main>
    </>
  );
}

function Squiggles() {
  const [known, setKnown] = useState(false);
  return (
    <Part title="Squiggle" note="Under a word the dictionary does not know. When it becomes known, the wave is pulled straight.">
      <p class="user-text">
        <Squiggle known={known}>Todos</Squiggle> <Squiggle known={known}>los</Squiggle> <Squiggle known={known}>umanos</Squiggle>{' '}
        <Squiggle known={known}>nasen</Squiggle> <Squiggle known={known}>libres</Squiggle>, unknown{' '}
        <Squiggle known={false}>gegé</Squiggle>, known <Squiggle known>ìyá</Squiggle>
      </p>
      <p class="word">
        <Squiggle known={known}>ẹ̀tọ́ kọ̀ọ̀kan</Squiggle>
      </p>
      <div class="row">
        <Button onClick={() => setKnown(!known)}>{known ? 'Underline again' : 'Let them go'}</Button>
      </div>
      <p class="kit-field on-field user-text">
        On a blue field: <Squiggle known={known}>umanos</Squiggle>
      </p>
    </Part>
  );
}

function Buttons() {
  const [pressed, setPressed] = useState(true);
  return (
    <Part title="Buttons" note="They say what happens. One primary button per screen at most.">
      <div class="row">
        <Button kind="primary">Accept 143 words</Button>
        <Button>Later</Button>
        <Button kind="quiet">Show another passage</Button>
      </div>
      <div class="row">
        <Button kind="primary" large>
          Start with my language
        </Button>
        <ButtonLink large href="#/kit">
          A link that looks like a button
        </ButtonLink>
      </div>
      <div class="row">
        <Button icon="check">Yes</Button>
        <Button icon="cross">No</Button>
        <Button pressed={pressed} onClick={() => setPressed(!pressed)}>
          Stays pressed
        </Button>
      </div>
      <div class="row">
        <Button kind="primary" disabled>
          Not possible now
        </Button>
        <Button disabled>Not possible now</Button>
        <Button kind="quiet" disabled>
          Not possible now
        </Button>
      </div>
      <div class="row kit-field on-field">
        <Button>On a blue field</Button>
      </div>
      <div class="row">
        <Mark />
        {(['check', 'cross', 'chevron', 'problem', 'note', 'file', 'search', 'undo'] as const).map((name) => (
          <Icon key={name} name={name} />
        ))}
      </div>
    </Part>
  );
}

const FRUIT = ['Apple', 'Apricot', 'Banana', 'Cherry', 'Fig', 'Grape', 'Mango', 'Papaya', 'Peach', 'Pear', 'Plum'];

function Fields() {
  const [text, setText] = useState('Talori');
  const [fruit, setFruit] = useState('');
  const [checked, setChecked] = useState(true);
  const [direction, setDirection] = useState<'ltr' | 'rtl'>('ltr');
  const found = FRUIT.filter((name) => name.toLowerCase().includes(fruit.toLowerCase()));
  return (
    <Part title="Fields" note="Label above, help below it, problems in words under the field.">
      <TextField label="Name" hint="This is the help text." value={text} onValue={setText} />
      <TextField label="Licence" optional placeholder="CC-BY-4.0" value="" onValue={() => undefined} />
      <TextField label="Language code" error="“q” is not a valid language code. It should look like “quz” or “az-Arab”." value="q" onValue={() => undefined} />
      <TextField label="In the user's language" user={{ lang: 'ug', dir: 'rtl' }} value="ئۇيغۇرچە" onValue={() => undefined} />
      <TextArea label="A longer text" value={text} onValue={setText} />
      <SelectField
        label="Written in"
        value={direction}
        onValue={(value) => setDirection(value as 'ltr' | 'rtl')}
        options={[
          { value: 'ltr', label: 'Latin' },
          { value: 'rtl', label: 'Arabic' },
        ]}
      />
      <Combobox
        label="Fruit"
        hint="Type “a”."
        value={fruit}
        onValue={setFruit}
        options={found.map((name) => ({ id: name, label: name, note: `${name.length} letters` }))}
        onChoose={setFruit}
        status={`${found.length} found`}
      />
      <RadioGroup
        legend="Direction of writing"
        value={direction}
        onValue={setDirection}
        options={[
          { value: 'ltr', label: 'From left to right' },
          { value: 'rtl', label: 'From right to left' },
        ]}
      />
      <Checkbox label="Accept common words without asking" hint="You can see and change them at any time." checked={checked} onChecked={setChecked} />
      <Checkbox label="Not possible now" disabled checked={false} onChecked={() => undefined} />
    </Part>
  );
}

function Navigation() {
  const [open, setOpen] = useState(false);
  return (
    <Part title="Tabs, menu, dialog" note="Places have addresses, so the tabs are links.">
      <Tabs
        label="Example"
        items={['Texts', 'Letters', 'Words', 'Endings', 'Try it', 'Take it home'].map((label) => ({
          href: '#/kit',
          label,
          current: label === 'Words',
        }))}
      />
      <div class="row">
        <Menu
          label="Menu"
          items={[
            { label: 'Save as a file', run: () => toast('Saved as “talori.spellseed”.') },
            { label: 'Not possible now', run: () => undefined, disabled: true },
            { label: 'Close project', run: () => toast('Closed'), apart: true },
          ]}
        />
        <Button onClick={() => setOpen(true)}>Open a dialog</Button>
      </div>
      {open && (
        <Dialog title="Remove “Talori” from this device?" onClose={() => setOpen(false)}>
          <p>Its texts and all your answers will be deleted from this browser. A file you saved earlier stays where it is.</p>
          <div class="dialog-actions">
            <Button kind="primary" onClick={() => setOpen(false)}>
              Remove this project
            </Button>
            <Button kind="quiet" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </Dialog>
      )}
    </Part>
  );
}

function Messages() {
  return (
    <Part title="Messages" note="A notice stays as long as it is true. A toast passes, and is read out by screen readers.">
      <Notice title="An English passage">
        <p>Lines 40 to 52 of “Harvest songs” look like English.</p>
        <Button kind="quiet">Leave these lines out</Button>
      </Notice>
      <Notice kind="done">
        <p>143 words were accepted.</p>
      </Notice>
      <Notice kind="problem" title="Not saved">
        <p>This browser refused to store the last changes. Save the project as a file so that nothing is lost.</p>
      </Notice>
      <div class="row">
        <Button onClick={() => toast('Saved as “talori.spellseed”.')}>Show a toast</Button>
        <Button onClick={() => toast('A new version of Spellseed is ready.', { label: 'Reload to use it', run: () => undefined })}>
          A toast with an action
        </Button>
      </div>
    </Part>
  );
}

const MANY = Array.from({ length: 100_000 }, (_, index) => `word ${index + 1}`);

function Lists() {
  return (
    <Part title="Lists and tables" note="The long list only builds the rows in view. This one has 100,000.">
      <ul class="ruled">
        <li>One entry per line of the exercise book</li>
        <li>and a rule under each</li>
      </ul>
      <div class="table-frame">
        <table class="table">
          <caption>Words that behave alike</caption>
          <thead>
            <tr>
              <th scope="col">Word</th>
              <th scope="col">Form</th>
              <th scope="col" class="number">
                Count
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>house</td>
              <td>houses</td>
              <td class="number">128</td>
            </tr>
            <tr>
              <td>garden</td>
              <td>gardens</td>
              <td class="number">9</td>
            </tr>
          </tbody>
        </table>
      </div>
      <LongList label="Many words" items={MANY} keyOf={(word) => word} height="20rem">
        {(word) => <span>{word}</span>}
      </LongList>
    </Part>
  );
}
