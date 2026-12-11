# Zod Playground

Web application (https://zod-playground.vercel.app/) that allows users to interact with the Zod library API.
Users can define schemas and test the validation of given values.
The app is designed to be user-friendly and easy to use.
It is a great tool for developers who are working with the Zod API and want to test their code on the fly without having to set up Zod locally.

## Use cases

- **Learn by doing**: Zod Playground shows you the validation result in the panel on the right.
- **Test different Zod versions**: Switch between different versions of Zod using the version picker.
- **Share schemas and values**: Share your schema and values with other developers by clicking the Share button and sending the URL.
- **Debug complex schemas**: Add multiple values to debug complex schema validation results.
- **Schema development**: Any other activity related to building and updating Zod schemas.
- **Test Zod localization**: Switch between different locales to see how Zod handles internationalized error messages and validation responses.

## Features

- Real-time validation
- Version switch
- Shareable links
- Validation result panels
- Dark/light mode
- Multi-language support

## Contribute

If you would like to contribute to Zod Playground, fork the repository and submit a pull request.
If you notice a bug or want to request a feature, feel free to open an issue.
Any kind of contribution is welcome.

### Run locally

To work on Zod Playground locally, install Node.js 24 or newer and npm.

```sh
git clone https://github.com/marilari88/zod-playground.git
cd zod-playground

npm i       # Install dependencies
npm run dev # Start the development server
```

### Test

The full test suite runs unit tests, performance tests, and Playwright end-to-end tests.
Install Playwright's browsers and system dependencies before the first run:

```sh
npm run test:install
npm test
```

## License

This project is licensed under the MIT License.
