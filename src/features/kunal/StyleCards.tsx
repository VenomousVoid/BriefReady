import { useState } from 'react';
import { STYLE_OPTIONS, TIMELINE_OPTIONS, BUDGET_OPTIONS } from '../../lib/logic/vagueWords';

interface StyleCardsProps {
  onStyleSelect?: (category: string, value: string) => void;
}

export default function StyleCards({ onStyleSelect }: StyleCardsProps) {
  const [selectedStyle, setSelectedStyle] = useState<string | null>(null);
  const [selectedTimeline, setSelectedTimeline] = useState<string | null>(null);
  const [selectedBudget, setSelectedBudget] = useState<string | null>(null);

  function handleSelect(category: 'style' | 'timeline' | 'budget', value: string) {
    if (category === 'style') setSelectedStyle(value);
    if (category === 'timeline') setSelectedTimeline(value);
    if (category === 'budget') setSelectedBudget(value);

    if (onStyleSelect) {
      onStyleSelect(category, value);
    }
  }

  return (
    <div className="style-cards-container">
      <section className="card-group">
        <h3 className="card-group-heading">Visual Style</h3>
        <div className="cards-grid">
          {STYLE_OPTIONS.map((option) => (
            <button
              key={option}
              className={`style-card ${selectedStyle === option ? 'selected' : ''}`}
              onClick={() => handleSelect('style', option)}
            >
              <span className="card-icon">🎨</span>
              <span className="card-label">{option}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="card-group">
        <h3 className="card-group-heading">Timeline</h3>
        <div className="cards-grid">
          {TIMELINE_OPTIONS.map((option) => (
            <button
              key={option}
              className={`style-card ${selectedTimeline === option ? 'selected' : ''}`}
              onClick={() => handleSelect('timeline', option)}
            >
              <span className="card-icon">⏱️</span>
              <span className="card-label">{option}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="card-group">
        <h3 className="card-group-heading">Budget</h3>
        <div className="cards-grid">
          {BUDGET_OPTIONS.map((option) => (
            <button
              key={option}
              className={`style-card ${selectedBudget === option ? 'selected' : ''}`}
              onClick={() => handleSelect('budget', option)}
            >
              <span className="card-icon">💰</span>
              <span className="card-label">{option}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
