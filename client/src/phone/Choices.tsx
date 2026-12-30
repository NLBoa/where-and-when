/** The first page's ways to play, all alike. Each leads to a page with `< BACK` in its top left corner. */
import './game-link.css';
import './choices.css';

const guess = (sample: boolean) => (sample ? 'guess sample photos' : 'guess your photos');
const Cub = ({ hat }: { hat: string }) => <img src={`/art/cub-sit-${hat}.png`} alt="" />;

/** With `sample` photos there is also a way to the owner's own. It goes once Immich is connected. */
export const Choices = ({ sample }: { sample: boolean }) => (
  <nav className="choices" aria-label="Games">
    <a className="game-link" href="/solo">
      <i>
        <Cub hat="yellow" />
      </i>
      <span>
        Play alone<small>{guess(sample)}</small>
      </span>
      <b aria-hidden="true">&gt;</b>
    </a>
    <a className="game-link" href="/host">
      <i>
        <Cub hat="blue" />
        <Cub hat="green" />
      </i>
      <span>
        With a group<small>{guess(sample)}</small>
      </span>
      <b aria-hidden="true">&gt;</b>
    </a>
    {sample && (
      <a className="game-link set-up" href="/setup">
        <i>
          <img src="/art/mama.png" alt="" />
        </i>
        <span>
          Use your photos<small>connect your Immich</small>
        </span>
        <b aria-hidden="true">&gt;</b>
      </a>
    )}
  </nav>
);
