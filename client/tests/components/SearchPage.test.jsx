import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import SearchPage from '../../src/app/dashboard/search/page';

const mockPush = jest.fn();
const mockSelectProject = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('../../src/contexts/ProjectsContext', () => ({
  useProjects: () => ({ selectProject: mockSelectProject }),
}));

jest.mock('../../src/lib/api', () => ({
  api: jest.fn(),
}));

const { api } = require('../../src/lib/api');

describe('SearchPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  it('submits search queries, toggles filter chips, and saves/applies views', async () => {
    api.mockImplementation((url) => {
      if (url.startsWith('/api/search/suggestions/')) {
        return Promise.resolve({
          success: true,
          suggestions: [{ label: 'Project: Mobile Launch', value: 'Mobile Launch', kind: 'project' }],
        });
      }
      return Promise.resolve({
        success: true,
        results: [
          {
            id: 10,
            type: 'task',
            title: 'Fix auth redirect bug',
            snippet: 'Handle oauth callback edge cases',
            project_id: 2,
            project_name: 'Mobile Launch',
          },
        ],
        counts: { total: 1, tasks: 1, projects: 0, comments: 0 },
      });
    });

    render(<SearchPage />);

    const input = screen.getByRole('searchbox', { name: /Search tasks, projects, and comments/i });
    fireEvent.change(input, { target: { value: '"auth redirect" -draft' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Search$/i }));
    });

    expect(api).toHaveBeenCalledWith(
      expect.stringContaining('/api/search/?q=%22auth+redirect%22+-draft'),
      undefined,
      false
    );
    expect(screen.getByText('Fix auth redirect bug')).toBeInTheDocument();

    // Toggle advanced filters and save as a view
    fireEvent.click(screen.getByRole('button', { name: /^Filters$/i }));
    fireEvent.change(screen.getByLabelText(/Priority/i), { target: { value: 'high' } });

    fireEvent.change(screen.getByLabelText(/Saved view name/i), { target: { value: 'Urgent Auth' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save view/i }));
    });

    const viewBtn = screen.getByRole('button', { name: 'Urgent Auth' });
    expect(viewBtn).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(viewBtn);
    });
    expect(api).toHaveBeenCalledWith(expect.stringContaining('priority=high'), undefined, false);
  });
});
