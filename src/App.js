import { useEffect, useState } from 'react';
import { BrowserRouter, Link, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import './employee.css';

const api = 'http://localhost:9999';
const employeePath = (id) => '/employees/' + encodeURIComponent(id);
const fullName = ({ lastName, firstName }) => lastName + ' ' + firstName;
const salaryText = (salary) => Number(salary).toLocaleString('vi-VN') + ' VND';

async function request(path, options = {}) {
  const response = await fetch(api + path, options);
  if (!response.ok) {
    const error = new Error('Request failed (' + response.status + ').');
    error.status = response.status;
    throw error;
  }
  return response.json();
}

function useData(paths) {
  const [result, setResult] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    Promise.all(paths.split(' ').map((path) => request(path, { signal: controller.signal })))
      .then((data) => setResult({ paths, data }))
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ paths, error });
      });
    return () => controller.abort();
  }, [paths]);
  return result.paths === paths ? result : {};
}

function departmentName(departments, id) {
  return departments.find((department) => String(department.id) === String(id))?.depName ?? 'Unknown';
}

function projectHours(projects, workons, employeeId) {
  const totals = new Map();
  for (const assignment of workons) {
    if (String(assignment.empId) === String(employeeId)) {
      const id = String(assignment.proId);
      totals.set(id, (totals.get(id) ?? 0) + Number(assignment.workHours));
    }
  }
  return projects.filter((project) => totals.has(String(project.id))).map((project) => ({
    ...project,
    hours: totals.get(String(project.id)),
  }));
}

function Directory() {
  const { data, error } = useData('/employees /departments /projects /workons');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState([]);
  const [deleted, setDeleted] = useState([]);
  const [deleting, setDeleting] = useState(null);
  const [deleteError, setDeleteError] = useState('');

  async function remove(employee) {
    if (!window.confirm('Delete ' + fullName(employee.empName) + '?')) return;
    setDeleting(employee.id);
    setDeleteError('');
    try {
      await request(employeePath(employee.id), { method: 'DELETE' });
      setDeleted((current) => [...current, employee.id]);
    } catch {
      setDeleteError('Could not delete the employee.');
    } finally {
      setDeleting(null);
    }
  }

  if (error) return <p role="alert">Could not load the employee directory.</p>;
  if (!data) return <p role="status">Loading information...</p>;
  const [employees, departments, projects, workons] = data;
  const term = search.trim().toLowerCase();
  const visible = employees.filter(({ id, depId, empName }) =>
    !deleted.includes(id) &&
    (!selected.length || selected.includes(String(depId))) &&
    [empName.firstName, empName.lastName].some((name) => name.toLowerCase().includes(term))
  ).sort((a, b) => b.empSalary - a.empSalary);

  return (
    <div className="directory">
      <aside>
        <fieldset>
          <legend>Departments</legend>
          {departments.map(({ id, depName }) => {
            const key = String(id);
            return (
              <label key={id}>
                <input type="checkbox" checked={selected.includes(key)} onChange={(event) => {
                  const checked = event.target.checked;
                  setSelected((current) => checked ? [...current, key] : current.filter((item) => item !== key));
                }} /> {depName}
              </label>
            );
          })}
          <button type="button" onClick={() => setSelected([])}>Reset filter</button>
        </fieldset>
      </aside>
      <section className="employee-list">
        <h1>Employee Directory</h1>
        <label>Search by employee name <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        {deleteError && <p role="alert">{deleteError}</p>}
        <table>
          <thead><tr>
            <th>ID</th><th>Full Name</th><th>Salary</th><th>Department</th><th>Dependents</th>
            <th>Participating Projects (Total Hours)</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {visible.map((employee) => {
              const { id, empName, empSalary, depId, dependents } = employee;
              const assignments = projectHours(projects, workons, id);
              return (
                <tr key={id}>
                  <td>{id}</td><td>{fullName(empName)}</td><td>{salaryText(empSalary)}</td>
                  <td>{departmentName(departments, depId)}</td><td>{dependents?.length ?? 0}</td>
                  <td>{assignments.map(({ proName, hours }) => proName + ' (' + hours + ' hours)').join('; ') || 'Has not participated'}</td>
                  <td className="actions">
                    <Link to={'/employee/detail/' + encodeURIComponent(id)}>Detail</Link>
                    <Link to={'/employee/edit/' + encodeURIComponent(id)}>Edit</Link>
                    <button type="button" disabled={deleting !== null} onClick={() => remove(employee)}>Delete</button>
                  </td>
                </tr>
              );
            })}
            {!visible.length && <tr><td colSpan="7">No employees found.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function EmployeePage({ edit }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error } = useData(employeePath(id) + ' /departments' + (edit ? '' : ' /projects /workons'));
  const missing = error?.status === 404;

  useEffect(() => {
    if (!missing) return;
    const timer = setTimeout(() => navigate('/', { replace: true }), 2000);
    return () => clearTimeout(timer);
  }, [missing, navigate]);

  if (error) return <p role="alert">{missing ? 'Employee not found. Returning to the directory...' : 'Could not load employee information.'}</p>;
  if (!data) return <p role="status">Loading information...</p>;
  const [employee, departments, projects, workons] = data;
  if (edit) return <EmployeeForm key={id} employee={employee} departments={departments} />;

  const dependents = employee.dependents ?? [];
  const assignments = projectHours(projects, workons, id);
  return (
    <section>
      <h1>Employee Profile: {fullName(employee.empName)}</h1>
      <dl>
        <dt>Employee ID</dt><dd>{employee.id}</dd>
        <dt>Gender</dt><dd>{employee.empGender}</dd>
        <dt>Date of Birth</dt><dd>{employee.empBirthdate}</dd>
        <dt>Salary</dt><dd>{salaryText(employee.empSalary)}</dd>
        <dt>Department</dt><dd>{departmentName(departments, employee.depId)}</dd>
        <dt>Supervisor ID</dt><dd>{employee.supervisorId ?? 'None'}</dd>
      </dl>
      <h2>Dependents</h2>
      {dependents.length ? (
        <table>
          <thead><tr><th>Full Name</th><th>Date of Birth</th><th>Relationship</th></tr></thead>
          <tbody>{dependents.map(({ fullName, birthDate, relationship }, index) => (
            <tr key={index}><td>{fullName}</td><td>{birthDate}</td><td>{relationship}</td></tr>
          ))}</tbody>
        </table>
      ) : <p>No dependents</p>}
      <h2>Participating Projects</h2>
      {assignments.length ? (
        <ul>{assignments.map(({ id, proName, hours }) => <li key={id}>{proName} — Assigned hours: {hours} hours</li>)}</ul>
      ) : <p>Has not participated in any project</p>}
      <button type="button" onClick={() => navigate('/')}>Back to directory</button>
    </section>
  );
}

function EmployeeForm({ employee, departments }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    firstName: employee.empName.firstName,
    lastName: employee.empName.lastName,
    salary: String(employee.empSalary),
    department: String(employee.depId ?? ''),
    gender: employee.empGender ?? '',
    birthdate: employee.empBirthdate ?? '',
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  function field(name) {
    return {
      id: name,
      value: form[name],
      'aria-invalid': Boolean(errors[name]),
      'aria-describedby': errors[name] ? name + '-error' : undefined,
      onChange: (event) => {
        const value = event.target.value;
        setForm((current) => ({ ...current, [name]: value }));
        setErrors((current) => ({ ...current, [name]: undefined }));
      },
    };
  }

  function errorMessage(name) {
    return errors[name] && <p className="field-error" role="alert" id={name + '-error'}>{errors[name]}</p>;
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    const firstName = form.firstName.trim();
    const lastName = form.lastName.trim();
    const salary = Number(form.salary);
    const department = departments.find(({ id }) => String(id) === form.department);
    const validation = {};
    if (!firstName) validation.firstName = 'First name is required.';
    if (!lastName) validation.lastName = 'Last name is required.';
    if (!Number.isFinite(salary) || salary <= 0) validation.salary = 'Salary must be greater than 0.';
    if (!department) validation.department = 'Select a department.';
    setErrors(validation);
    if (Object.keys(validation).length) return;

    setSaving(true);
    setSaveError('');
    try {
      const path = employeePath(employee.id);
      const current = await request(path);
      await request(path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...current,
          empName: { ...current.empName, firstName, lastName },
          empSalary: salary,
          depId: Number(department.id),
          empGender: form.gender,
          empBirthdate: form.birthdate,
        }),
      });
      window.alert('Employee profile updated successfully!');
      navigate('/');
    } catch {
      setSaveError('Could not save the employee profile.');
      setSaving(false);
    }
  }

  return (
    <section>
      <h1>Edit Employee Profile</h1>
      <form className="employee-form" noValidate onSubmit={save}>
        <fieldset disabled={saving}>
          <label htmlFor="firstName">First Name</label>
          <input {...field('firstName')} required />
          {errorMessage('firstName')}
          <label htmlFor="lastName">Last Name</label>
          <input {...field('lastName')} required />
          {errorMessage('lastName')}
          <label htmlFor="salary">Salary (VND)</label>
          <input {...field('salary')} type="number" step="any" required />
          {errorMessage('salary')}
          <label htmlFor="department">Department</label>
          <select {...field('department')} required>
            <option value="">Select a department</option>
            {departments.map(({ id, depName }) => <option key={id} value={id}>{depName}</option>)}
          </select>
          {errorMessage('department')}
          <label htmlFor="gender">Gender</label>
          <select {...field('gender')}>
            {[...new Set(['', 'Male', 'Female', employee.empGender ?? ''])].map((value) => (
              <option key={value} value={value}>{value || 'Select gender'}</option>
            ))}
          </select>
          <label htmlFor="birthdate">Birthdate</label>
          <input {...field('birthdate')} type="date" />
          {saveError && <p role="alert">{saveError}</p>}
          <div className="actions">
            <button type="button" onClick={() => navigate('/')}>Cancel</button>
            <button type="submit">{saving ? 'Saving...' : 'Save Changes'}</button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <nav><Link to="/">Employee System</Link></nav>
      <main>
        <Routes>
          <Route path="/" element={<Directory />} />
          <Route path="/employee/detail/:id" element={<EmployeePage />} />
          <Route path="/employee/edit/:id" element={<EmployeePage edit />} />
          <Route path="*" element={<p>Page not found. <Link to="/">Back to directory</Link></p>} />
        </Routes>
      </main>
    </BrowserRouter>
  );
}
