import React, { useRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import TaskCard from '../../src/components/todo/TaskCard';
import TaskDrawer from '../../src/components/todo/TaskDrawer';
import { usePullToRefresh } from '../../src/hooks/useTouchGestures';

jest.mock('../../src/contexts/ProjectsContext', () => ({
  useProjects: () => ({
    tasks: [
      {
        id: 1,
        title: 'Ship accessibility pass',
        status: 'todo',
        priority: 'high',
        description: 'Verify keyboard and touch flows.',
        comments: [],
        attachments: [],
      },
    ],
    addTaskComment: jest.fn(),
    deleteTaskComment: jest.fn(),
    removeTaskAttachment: jest.fn(),
    isTaskPending: () => false,
    getTaskPendingOperation: () => undefined,
  }),
}));

jest.mock('../../src/contexts/UserContext', () => ({
  useUser: () => ({ user: { full_name: 'Jane Doe' } }),
}));

function PullRefreshHarness({ onRefresh }) {
  const ref = useRef(null);
  const { pullDistance, isRefreshing, isReady } = usePullToRefresh({
    targetRef: ref,
    onRefresh,
    threshold: 50,
  });

  return (
    <div ref={ref} data-testid="pull-area">
      <span>{isRefreshing ? 'refreshing' : isReady ? 'ready' : `pull:${pullDistance}`}</span>
    </div>
  );
}

describe('Mobile touch gestures and WCAG AA keyboard navigation', () => {
  it('supports keyboard opening, status-move menu, and horizontal swipe on TaskCard', () => {
    const onOpen = jest.fn();
    const onMoveStatus = jest.fn();
    const onDropdownToggle = jest.fn();
    const task = { id: 1, title: 'Ship accessibility pass', status: 'todo', priority: 'high' };

    const { rerender } = render(
      <TaskCard
        task={task}
        openDropdown={false}
        onOpen={onOpen}
        onMoveStatus={onMoveStatus}
        onDropdownToggle={onDropdownToggle}
      />
    );

    // Screen reader text exposes priority instead of color alone
    expect(screen.getByText('high priority')).toBeInTheDocument();

    // Keyboard-accessible title button opens the task
    fireEvent.click(screen.getByRole('button', { name: 'Ship accessibility pass' }));
    expect(onOpen).toHaveBeenCalledWith(1);

    // Actions menu button exposes ARIA menu state
    const menuBtn = screen.getByRole('button', { name: /Task actions for Ship accessibility pass/i });
    expect(menuBtn).toHaveAttribute('aria-haspopup', 'menu');
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false');

    // Horizontal swipe right advances todo -> in-progress
    const card = screen.getByRole('article');
    fireEvent.touchStart(card, { touches: [{ clientX: 20, clientY: 100 }] });
    fireEvent.touchEnd(card, { changedTouches: [{ clientX: 120, clientY: 105 }] });
    expect(onMoveStatus).toHaveBeenCalledWith(1, 'in-progress');

    // Vertical scroll is ignored (does not fire swipe)
    onMoveStatus.mockClear();
    fireEvent.touchStart(card, { touches: [{ clientX: 50, clientY: 50 }] });
    fireEvent.touchEnd(card, { changedTouches: [{ clientX: 110, clientY: 220 }] });
    expect(onMoveStatus).not.toHaveBeenCalled();

    // Open menu exposes keyboard alternative to drag-and-drop (WCAG 2.5.7) + delete confirm
    const onDelete = jest.fn();
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    rerender(
      <TaskCard
        task={task}
        openDropdown
        onOpen={onOpen}
        onDelete={onDelete}
        onMoveStatus={onMoveStatus}
        onDropdownToggle={onDropdownToggle}
      />
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Done' }));
    expect(onMoveStatus).toHaveBeenCalledWith(1, 'done');

    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledWith(1);
    confirmSpy.mockRestore();
  });

  it('triggers pull-to-refresh when pulled past threshold at scroll top', async () => {
    const onRefresh = jest.fn().mockResolvedValue(undefined);
    render(<PullRefreshHarness onRefresh={onRefresh} />);

    const area = screen.getByTestId('pull-area');
    fireEvent.touchStart(area, { touches: [{ clientX: 100, clientY: 10 }] });
    fireEvent.touchMove(area, { touches: [{ clientX: 100, clientY: 150 }] });
    expect(screen.getByText('ready')).toBeInTheDocument();

    await act(async () => {
      fireEvent.touchEnd(area);
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('exposes dialog semantics, arrow-key tabs, and Escape close in TaskDrawer', () => {
    const onClose = jest.fn();
    render(<TaskDrawer taskId={1} isOpen onClose={onClose} />);

    const dialog = screen.getByRole('dialog', { name: /Ship accessibility pass/i });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveFocus();

    const tablist = screen.getByRole('tablist', { name: /Task details sections/i });
    fireEvent.keyDown(tablist, { key: 'ArrowRight' });
    const commentsTab = screen.getByRole('tab', { name: /Comments/i });
    expect(commentsTab).toHaveAttribute('aria-selected', 'true');
    expect(commentsTab).toHaveFocus();
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', commentsTab.id);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
