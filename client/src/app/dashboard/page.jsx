"use client";

import React, { useMemo, useState, useEffect, useRef, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams, useRouter } from 'next/navigation';
import { useProjects } from '../../contexts/ProjectsContext';
import { DashboardSkeleton } from '../../components/SkeletonLoader';
import { TaskCard } from '../../components/todo';
import { usePullToRefresh } from '../../hooks/useTouchGestures';
import styles from './dashboard.module.scss';

const CreateTaskModal = dynamic(() => import('../../components/todo').then(mod => ({ default: mod.CreateTaskModal })), {
  loading: () => null,
  ssr: false,
});

const TaskEditModal = dynamic(() => import('../../components/todo').then(mod => ({ default: mod.TaskEditModal })), {
  loading: () => null,
  ssr: false,
});

const TaskDrawer = dynamic(() => import('../../components/todo').then(mod => ({ default: mod.TaskDrawer })), {
  loading: () => null,
  ssr: false,
});

function DashboardPageContent() {
  // Board state combines project context data with local UI state for modals, drawers, and menus.
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    projects,
    tasks,
    isLoading: projectsLoading,
    selectedProjectId,
    selectProject,
    createProject,
    createTask,
    moveTaskStatus,
    updateTask,
    deleteTask,
    isTaskPending,
    getTaskPendingOperation,
    refreshData,
  } = useProjects();

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [isQuickAdding, setIsQuickAdding] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [drawerTaskId, setDrawerTaskId] = useState(null);
  const [openDropdown, setOpenDropdown] = useState(null);
  const dropdownRef = useRef(null);
  const boardRef = useRef(null);

  const { pullDistance, isRefreshing, isReady } = usePullToRefresh({
    targetRef: boardRef,
    onRefresh: refreshData,
  });

  // Close task action menus when focus moves outside the dropdown area.
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setOpenDropdown(null);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const taskToEdit = editingTaskId ? tasks.find((t) => t.id === editingTaskId) : null;

  // Keep edit and detail overlays in sync when a task is deleted or moved out from under the page.
  useEffect(() => {
    if (editingTaskId && !taskToEdit) {
      setEditingTaskId(null);
    }
  }, [editingTaskId, taskToEdit]);

  useEffect(() => {
    if (drawerTaskId && !tasks.find((t) => t.id === drawerTaskId)) {
      setDrawerTaskId(null);
    }
  }, [drawerTaskId, tasks]);

  // Command palette and URL query hooks can open the create-task flow from outside this page.
  useEffect(() => {
    const handler = () => setIsCreateOpen(true);
    window.addEventListener('command-palette:new-task', handler);
    return () => window.removeEventListener('command-palette:new-task', handler);
  }, []);

  useEffect(() => {
    if (searchParams.get('openCreate') === '1') {
      setIsCreateOpen(true);
      const url = new URL(window.location.href);
      url.searchParams.delete('openCreate');
      router.replace(url.pathname + (url.search || ''), { scroll: false });
    }
  }, [searchParams, router]);

  // Task mutations delegate optimistic updates and rollback behavior to ProjectsContext.
  const handleDropdownToggle = (taskId) => {
    setOpenDropdown(openDropdown === taskId ? null : taskId);
  };

  const handleMoveToProject = async (taskId, newProjectId) => {
    setOpenDropdown(null);
    try {
      await updateTask(taskId, { projectId: newProjectId });
    } catch {
      // optimistic revert handled in context
    }
  };

  const handleDeleteTask = async (taskId) => {
    setOpenDropdown(null);
    if (drawerTaskId === taskId) setDrawerTaskId(null);
    try {
      await deleteTask(taskId);
    } catch {
      // optimistic revert handled in context
    }
  };

  const handleMoveStatus = async (taskId, status) => {
    try {
      await moveTaskStatus(taskId, status);
    } catch {
      // optimistic revert handled in context
    }
  };

  const handleQuickAdd = async (e) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed || !selectedProjectId || isQuickAdding) return;
    setIsQuickAdding(true);
    try {
      await createTask(selectedProjectId, { title: trimmed, status: 'todo' });
      setQuickTitle('');
    } finally {
      setIsQuickAdding(false);
    }
  };

  // Only show tasks for the active project; columns below group this list by status.
  const projectTasks = useMemo(() => {
    if (!selectedProjectId) return [];
    return tasks.filter((t) => t.projectId === selectedProjectId);
  }, [tasks, selectedProjectId]);

  const columns = [
    { key: 'todo', title: 'To Do', color: '#e74c3c' },
    { key: 'in-progress', title: 'In Progress', color: '#f39c12' },
    { key: 'done', title: 'Done', color: '#27ae60' },
  ];

  const selectedProject = projects.find((p) => p.id === selectedProjectId);

  // Initial and empty-project states keep the board from rendering incomplete project data.
  if (projectsLoading && projects.length === 0) {
    return <DashboardSkeleton />;
  }

  if (!selectedProject) {
    return (
      <div className={styles.dashboardPage}>
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            <h1>Dashboard</h1>
            <p>{projects.length > 0 ? 'Choose a project to open its board' : 'Create your first project to start tracking tasks'}</p>
          </div>
          <div className={styles.headerRight}>
            <button type="button" className={styles.addProjectBtn} onClick={() => createProject({ name: 'New Project' })}>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
              </svg>
              Create Project
            </button>
          </div>
        </div>
        {projects.length > 0 && (
          <div className={styles.emptyProjectCard}>
            <h2>Your projects</h2>
            <div className={styles.emptyProjectList}>
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={styles.emptyProjectBtn}
                  onClick={() => selectProject(p.id)}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={boardRef} className={styles.dashboardPage}>
      {(pullDistance > 0 || isRefreshing) && (
        <div
          className={styles.pullIndicator}
          style={{ height: `${Math.max(36, pullDistance)}px` }}
          role="status"
          aria-live="polite"
        >
          {isRefreshing ? 'Refreshing tasks...' : isReady ? 'Release to refresh' : 'Pull to refresh'}
        </div>
      )}
      {/* Board header: current project context and primary create-task action. */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <h1>{selectedProject.name}</h1>
          <p>Manage your tasks and track progress</p>
        </div>
        <div className={styles.headerRight}>
          <button type="button" className={styles.addProjectBtn} onClick={() => setIsCreateOpen(true)}>
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
            </svg>
            Add Task
          </button>
        </div>
      </div>

      {/* Kanban board: each column accepts dropped task cards and updates task status. */}
      <div className={styles.boardWrapper}>
        {columns.map((col) => {
          const columnTasks = projectTasks.filter((t) => t.status === col.key);
          return (
          <div
            key={col.key}
            className={styles.boardColumn}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              let taskId = parseInt(e.dataTransfer.getData('taskId'), 10);
              if (!taskId) {
                taskId = parseInt(e.dataTransfer.getData('text/plain'), 10);
              }
              if (taskId) {
                handleMoveStatus(taskId, col.key);
              }
            }}
          >
            <div className={styles.columnHeader}>
              <div className={styles.titleRow}>
                <h2 className={styles.title}>{col.title}</h2>
                <span className={styles.columnCount} aria-label={`${columnTasks.length} tasks`}>
                  {columnTasks.length}
                </span>
              </div>
            </div>
            {col.key === 'todo' && (
              <form className={styles.quickAddForm} onSubmit={handleQuickAdd}>
                <input
                  type="text"
                  className={styles.quickAddInput}
                  placeholder="Quick add task..."
                  aria-label="Quick add task title"
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  disabled={isQuickAdding}
                />
                <button
                  type="submit"
                  className={styles.quickAddBtn}
                  disabled={!quickTitle.trim() || isQuickAdding}
                >
                  {isQuickAdding ? 'Adding...' : 'Add'}
                </button>
              </form>
            )}
            <div
              className={styles.cards}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.classList.add(styles.dragOver);
              }}
              onDragLeave={(e) => {
                e.currentTarget.classList.remove(styles.dragOver);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.classList.remove(styles.dragOver);
                let taskId = parseInt(e.dataTransfer.getData('taskId'), 10);
                if (!taskId) {
                  taskId = parseInt(e.dataTransfer.getData('text/plain'), 10);
                }
                if (taskId) {
                  handleMoveStatus(taskId, col.key);
                }
              }}
              role="region"
              aria-label={`${col.title} column - drop tasks here`}
              data-column={col.key}
            >
              {/* Task cards expose detail, edit, delete, move-project, drag, and pending states. */}
              {columnTasks.map((t) => (
                  <TaskCard
                    key={t.id}
                    task={t}
                    projects={projects}
                    showStatus={false}
                    showDropdown
                    openDropdown={openDropdown === t.id}
                    onDropdownToggle={handleDropdownToggle}
                    onOpen={(id) => setDrawerTaskId(id)}
                    onViewDetails={(id) => {
                      setOpenDropdown(null);
                      setDrawerTaskId(id);
                    }}
                    onEdit={(id) => {
                      setOpenDropdown(null);
                      setEditingTaskId(id);
                    }}
                    onDelete={handleDeleteTask}
                    onMoveToProject={handleMoveToProject}
                    onMoveStatus={handleMoveStatus}
                    draggable
                    isPending={isTaskPending(t.id)}
                    pendingOperation={getTaskPendingOperation(t.id)}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('taskId', String(t.id));
                      e.dataTransfer.setData('text/plain', String(t.id));
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.dropEffect = 'move';
                      e.currentTarget.classList.add(styles.dragging);
                    }}
                    onDragEnd={(e) => {
                      e.currentTarget.classList.remove(styles.dragging);
                    }}
                    className={styles.kanbanTaskCard}
                  />
                ))}
              {columnTasks.length === 0 && (
                <div className={styles.emptyColumn}>
                  No tasks in {col.title}. Drop a card here{col.key === 'todo' ? ' or add one above.' : '.'}
                </div>
              )}
            </div>
          </div>
          );
        })}
      </div>

      {/* Mount overlays on demand so their dynamic chunks load only when opened. */}
      {drawerTaskId && (
        <TaskDrawer
          taskId={drawerTaskId}
          isOpen={!!drawerTaskId}
          onClose={() => setDrawerTaskId(null)}
          onEdit={(id) => {
            setDrawerTaskId(null);
            setEditingTaskId(id);
          }}
        />
      )}

      {isCreateOpen && (
        <CreateTaskModal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          projectId={selectedProjectId}
          defaultStatus="todo"
        />
      )}

      {taskToEdit && (
        <TaskEditModal
          isOpen={!!editingTaskId}
          onClose={() => setEditingTaskId(null)}
          task={taskToEdit}
          projectId={selectedProjectId}
        />
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    // Suspense is required because this route reads search params on the client.
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardPageContent />
    </Suspense>
  );
}
