# Modular Programming

* Partition source code into modular solutions
* Compile modules on Linux and Windows platforms

A modular design consists of a set of **modules**, which are developed and tested separately. Modular programming implements modular designs and is supported by both procedural and object-oriented languages.

The C programming language supports modular design through library modules composed of functions. The `stdio` module provides input and output support while hiding its implementation details; typically, the implementation for `scanf()` and `printf()` ships in binary form with the compiler. The `stdio.h` header file provides the interface, which is all that we need to complete our source code.

This chapter describes how to create a module in an **object-oriented language** using C++, how to compile the source code for each module separately, and how to link the compiled code into a single executable binary. The chapter concludes with an example of a unit test on a module.

---

# Modules

A well-designed module is a highly cohesive unit that couples loosely to other modules. The module addresses one aspect of the programming solution and hides as much detail as practically possible.

A compiler translates the module's source code independently of the source code for other modules into its own unit of binary code.

Consider the schematic of the Transaction application:

* The `main` module accesses the `Transaction` module.
* The `Transaction` module accesses the `iostream` module.
* The `Transaction` module defines the transaction functions used by the application.
* The `iostream` module defines the `cout` and `cin` objects used by the application.

[Transaction](https://intro2oop.sdds.ca/assets/images/11-Transaction-28cbeb74ebafe2b61d83f030101e157c.png)

To translate the source code of any module, the compiler only needs certain external information. This information includes the names used within the module but defined outside the module.

To enable this in C++, we store the source code for each module in two separate files:

* **Header file** — defines the class and declares the function prototypes.
* **Implementation file** — defines the functions and contains all of the logic.

The file extension `.h` (or `.hpp`) identifies the header file. The file extension `.cpp` identifies the implementation file.

> **Note:** The names of the header files for the standard C++ libraries do not include a file extension. For example, `<iostream>` is the header file for the `cout` and `cin` objects.

## Example

The implementation file for the `main` module includes the header files for itself (`main.h`) and the `Transaction` module (`Transaction.h`).

* `main.h` contains definitions specific to the `main` module.
* `Transaction.h` contains definitions specific to the `Transaction` module.

The implementation file for the `Transaction` module includes:

* `Transaction.h`
* The `iostream` module

An implementation file can include several header files but **does not include any other implementation file**.

[Transaction Module](https://intro2oop.sdds.ca/assets/images/12-TransactionModule-72a03147282542aa0401c09965703782.png)

We compile each implementation (`*.cpp`) file separately and only once. We do not compile header (`*.h`) files because they are already included in the implementation files.

A compiled version of `iostream`'s implementation file is part of the system library.

---

# Stages of Compilation

Comprehensive compilation consists of three independent but sequential stages:

1. **Preprocessor** — interprets all directives and creates a single translation unit for the compiler:

   * Inserts the contents of all `#include` header files.
   * Substitutes all `#define` macros.
2. **Compiler** — compiles each translation unit separately and creates a corresponding binary version.
3. **Linker** — assembles the various binary units along with the system binaries to create one complete executable binary.

[Compiler](https://intro2oop.sdds.ca/assets/images/14-compiler-72dbcd2e9f0474dac6ec1a0901e05993.png)

---

# A Modular Example

Consider a trivial accounting application that accepts journal transactions from the standard input device and displays them on the standard output device. For presentation simplicity, the application does not perform any intermediate calculation.

The application design consists of two modules:

* **Main** — supervises the processing of each transaction.
* **Transaction** — defines the input and output logic for a single transaction.

## Transaction Module

The transaction module defines a structure and functions for a single transaction.

### Transaction

Holds the information for a single transaction in memory.

The related functions are global functions:

* `enter()` — accepts transaction data from the standard input device.
* `display()` — displays transaction data on the standard output device.

### Transaction.h

The header file for our **Transaction** module defines the `Transaction` type and declares the prototypes for the two functions:

```cpp
// Modular Example
// Transaction.h

struct Transaction {
    int acct;      // account number
    char type;     // credit 'c' debit 'd'
    double amount; // transaction amount
};

void enter(struct Transaction* tr);
void display(const struct Transaction* tr);
```

Note the UML naming convention and the extension on the name of the header file.

### Transaction.cpp

The implementation file for our **Transaction** module defines the two functions. This file includes the system header file for access to the **cout** and **cin** objects and the header file for access to the **Transaction** type.

```cpp
// Modular Example
// Transaction.cpp

#include <iostream> // for cout, cin
#include "Transaction.h"  // for Transaction
using namespace std;

// prompts for and accepts Transaction data
//
void enter(struct Transaction* tr) {

    cout << "Enter the account number : ";
    cin  >> tr->acct;
    cout << "Enter the account type (d debit, c credit) : ";
    cin  >> tr->type;
    cout << "Enter the account amount : ";
    cin  >> tr->amount;
}

// displays Transaction data
//
void display(const struct Transaction* tr) {

    cout << "Account " << tr->acct;
    cout << ((tr->type == 'd') ? " Debit $" : " Credit $") << tr->amount;
    cout << endl;
}
```

Note the **`.cpp`** extension on the name of this implementation file.

---

## Main Module

The main module defines a **Transaction** object and accepts input and displays data for each of three transactions.

### main.h

The header file for our **Main** module `#defines` the number of transactions:

```cpp
// Modular Example
// main.h

#define NO_TRANSACTIONS 3
```

### main.cpp

The implementation file for our **Main** module defines the `main()` function. We `#include` the header file to provide the definition of the `Transaction` type:

```cpp
#include "main.h"
#include "Transaction.h"

int main() {
    int i;
    struct Transaction tr;

    for (i = 0; i < NO_TRANSACTIONS; i++) {
        enter(&tr);
        display(&tr);
    }
}
```

---

# Command Line Compilation

## Linux

```bash
g++ main.cpp Transaction.cpp -o accounting -Wall
```

* `-o accounting` — the compiled application (executable) will be named **accounting**.
* `-Wall` — the compiler will report all warnings.

To run the executable:

```bash
accounting
```

## Legacy Linux

To compile an application that includes a C++11 feature on a legacy Linux installation, we may need to specify the standard option.

For example, to access C++11 features on the GCC 4.6 installation on the matrix cluster, we add the `-std=c++11` option:

```bash
g++ main.cpp Transaction.cpp -o accounting -Wall -std=c++11
```

* `-std=c++11` — the code will be compiled using the C++11 standard.

---

# Visual Studio

## Command Line

To compile the application at the command line on a Windows platform using the Visual Studio compiler:

```cmd
cl /Fe accounting main.cpp Transaction.cpp
```

The `/Fe` option identifies the name of the executable. The names of the two implementation files follow this option.

To run the executable:

```text
accounting
```

## IDE

**Integrated Development Environments (IDEs)** are software development applications that integrate features for coding, compiling, testing, and debugging source code in different languages.

The **IDE** used in this course is Microsoft's Visual Studio.

### Build and Execute

The following steps build and execute a modular application in Visual Studio 2022 or newer:

1. Start Visual Studio.
2. On the opening dialog, select **Create a new Project**.
3. On the Create a new project dialog, select:

   * **Empty Project**
   * **C++**
   * **Windows**
   * **Console**
4. Click/Tap **Next**.
5. On the Configure your new project dialog:

   * In **Project name**, type the name of your task, such as `workshop1` or `project`.
   * In **Location**, press `...` and select a folder in which you would like the project folder to reside.
   * Leave the solution name untouched.
   * Check **Place solution and project in the same directory**.
   * Click/Tap **Create**.
6. In the **Solution Explorer** window:

   * If Solution Explorer is not open, select **View → Solution Explorer** or press `Ctrl+Alt+L`.
   * Right-click the project name and select **Add New Item**.
   * For CPP files, select **Visual C++/Code → C++ file** and add your `.cpp` files.
   * For header files, select **Visual C++/Code → Header File** and add your `.h` files.
   * Click/Tap **Add**.
7. To compile and run:

   * Select **Debug → Start Without Debugging**, or press `Ctrl+F5`.

The input prompts and execution results appear in a Visual Studio command prompt window.

---

# Unit Tests

Unit testing is integral to modular programming.

A **unit test** is a code snippet that tests a single assumption in a module or **work unit** of a complete application.

Each **work unit** is a single logical component with a simple interface. Functions and classes are typical examples.

We use unit tests to examine the **work units** in an application and rerun the tests after each upgrade. We store the test suite in a separate module.

---

# Calculator Example

Consider a **Calculator** module that:

* Raises an integer to the power of an integer exponent.
* Determines the integer exponent to which an integer base has been raised to obtain a given result.

The header file for the **Calculator** module includes the prototypes for these two work units:

```cpp
// Calculator.h
// ...

int power(int, int);
int exponent(int, int);
```

The suite of unit tests for this module checks if the implementations return the expected results.

The header file for the **Tester** module contains:

```cpp
// Tester.h

int testSuite(int BASE, int EXPONENT, int RESULT);
```

The implementation file for the **Tester** module contains:

```cpp
// Tester.cpp

#include<iostream>
using namespace std;
#include "Calculator.h"

int testSuite(int BASE, int EXPONENT, int RESULT) {
    int passed = 0;
    int result;

    result = power(BASE, EXPONENT);

    if (result == RESULT) {
        cout << "Raise to Power Test Passed" << endl;
        passed++;
    }
    else {
        cout << "Raise to Power Test Failed" << endl;
    }

    result = exponent(RESULT, BASE);

    if (result == EXPONENT) {
        cout << "Find Exponent Test Passed" << endl;
        passed++;
    }
    else {
        cout << "Find Exponent Test Failed" << endl;
    }

    return passed;
}
```

A first attempt at implementing the **Calculator** module might look like:

```cpp
// Calculator.cpp

#include "Calculator.h"

int power(int base, int exp) {
   int i, result = 1;

   for (i = 0; i < exp; i++)
       result *= base;

   return result;
}

int exponent(int result, int base) {
   int exp = 0;

   while(result >= base) {
       exp++;
       result /= base;
   }

   return exp;
}
```

## Test Main

```cpp
// Test Main
// testmain.cpp

#include<iostream>
using namespace std;
#include "Tester.h"

int main() {
    int passed = 0;

    passed += testSuite(5, 3, 125);
    passed += testSuite(5, -3, 0.008);

    cout << passed << " Tests Passed" << endl;
}
```

### Output

```text
Raise to Power Test Passed
Find Exponent Test Passed
Raise to Power Test Failed
Find Exponent Test Failed
2 Tests Passed
```

The tester shows that this implementation does not handle negative-valued bases correctly and needs upgrading.

---

# Good Programming Practice

It is good programming practice to write the suite of unit tests for the work units in a module as soon as we have defined the header file and before coding the bodies of the work units.

As we complete implementation details, we continue testing our module to ensure that it produces the results that we expect and to identify the work that needs to be done.

---

# Debugging Techniques

## Programming Errors

Programming errors that require debugging skills are of two kinds:

* Syntactic
* Semantic

## Syntactic Errors

Syntactic errors are errors that break the rules of the programming language.

Common syntactic errors in C++ programs include:

* Missing semicolon after a `struct` or `class` definition.
* Unnecessary semicolon terminator in a `#define` directive.
* Undeclared variable name or missing header file.
* Mismatched parentheses.
* Left side of an assignment expression is not a defined memory location.
* Missing `return` statement.

## Semantic Errors

Semantic errors are errors that fail to implement the intent and meaning of the program designer.

Common semantic errors include:

* `=` instead of `==`
* Iteration without a body (`for`/`while` followed by a semicolon)
* Uninitialized variable
* Infinite iteration
* Incorrect operator order in a compound expression
* Dangling `else`
* Off-by-one iteration
* Integer division and truncation
* Mismatched data types
* `&` instead of `&&`
* Identifying errors

---

# Identifying Errors

## Syntactic Errors

Techniques for identifying syntactic errors include:

* IDE IntelliSense
* Compiler error messages (compiler output)
* Comparing error messages from different compilers; some are more cryptic than others
* Reading code statements (walkthroughs)

## Semantic Errors

Techniques for identifying semantic errors include:

* **Vocalization** — use your sense of hearing to identify the error, especially with compound conditions.
* **Intermediate output** — use `cout` statements at critical stages.
* **Walkthrough tables**
* **Interactive debugging**, using:

  * Visual Studio IDE — integrated debugger for Windows operating systems.
  * Eclipse IDE — integrated debugger for Linux operating systems.
  * `gdb` — GNU debugger for `gcc`.

---

# IDE Tracing Example

The following steps trace through the execution of the Transaction application using the Visual Studio IDE debugger:

1. Select the file named `main.cpp`.
2. Move the cursor to the left-most column of the `for` statement in the `main()` function and left-click. This places a red dot in that column, identifying a breakpoint.
3. Move the cursor to the left-most column of the closing brace for the function and left-click. This places another breakpoint.
4. Select **Debug → Start Debugging**. Execution should pause at the first executable statement.
5. Observe the values under the **Locals** tab in the window below the source code.
6. Press **F10** and answer the three input prompts.
7. Select the source code window.
8. Observe the values under the **Locals** tab.
9. Press **F10** three times and note the value of `i`.
10. Press **F5**, note where execution pauses, and observe the value of `i`.
11. Press **F5** again to exit.

The keystrokes for the various debugging options are listed next to the submenu items under the **Debug** menu.

---

# Summary

* A module consists of a header file and an implementation file.
* A module's header file declares the names that are exposed to client modules.
* A module's implementation file defines the module's logic.
* A module's implementation file needs the header files of those modules that define classes or functions used in the implementation file.
* The three stages of creating an executable are preprocessing, compiling, and linking.
* It is good practice to write the suite of unit tests for each module of an application before coding the module's implementation.

---

# Exercises

* Upgrade the Calculator module to pass all of the tests and add further tests to improve robustness.
* Complete the Workshop on Compiling Modules.
* Read Wikipedia on Modular Programming.
