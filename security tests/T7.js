
import http from 'k6/http';
import { check } from 'k6';

export const options = {
  scenarios: {
    login_test: {
      executor: 'constant-arrival-rate',
      rate: 2,
      timeUnit: '1s',
      duration: '70s',
      preAllocatedVUs: 2,
      maxVUs: 5,
    },
  },

};

export default function () {
  const response = http.post(
    'http://127.0.0.1:3000/api/auth/login',
    JSON.stringify({
      email: 'test@example.com',
      password: 'DefinitelyWrongPassword123!'
    }),
    {
      headers: {
        'Content-Type': 'application/json',
      },
    }
  );

  check(response, {
    'authentication rejected':
      (r) => r.status === 401,
  });
}
